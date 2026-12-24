use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, ToSocketAddrs};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::sync::Mutex;

const HOST: &str = "127.0.0.1:3000";
static CPU_PREV: Mutex<(u64,u64)> = Mutex::new((0,0));

fn read(path: &str) -> String { fs::read_to_string(path).unwrap_or_default() }
fn number(s: &str) -> u64 { s.parse().unwrap_or(0) }
fn json_escape(s: &str) -> String { s.replace('\\', "\\\\").replace('"', "\\\"").replace('\n', "\\n") }
fn timestamp() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    // ISO timestamp in UTC, using a small civil-date conversion.
    let days = (secs / 86400) as i64; let rem = secs % 86400;
    let z = days + 719468; let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097; let yoe = (doe - doe/1460 + doe/36524 - doe/146096) / 365;
    let mut year = yoe + era * 400; let doy = doe - (365*yoe + yoe/4 - yoe/100);
    let mp = (5*doy + 2)/153; let day = doy - (153*mp+2)/5 + 1;
    let month = mp + if mp < 10 { 3 } else { -9 }; if month <= 2 { year += 1; }
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.000Z", year, month, day, rem/3600, rem%3600/60, rem%60)
}
fn uptime() -> u64 { read("/proc/uptime").split_whitespace().next().unwrap_or("0").split('.').next().unwrap_or("0").parse().unwrap_or(0) }
fn cpu() -> (u64, u64) {
    let line = read("/proc/stat").lines().next().unwrap_or("");
    let v: Vec<u64> = line.split_whitespace().skip(1).map(number).collect();
    if v.len() < 4 { return (0, 0); }
    let total: u64 = v.iter().sum(); (total, v[3] + v.get(4).copied().unwrap_or(0))
}
fn cpu_count() -> usize { read("/proc/cpuinfo").lines().filter(|l| l.starts_with("processor\t")).count().max(1) }
fn memory() -> String {
    let mut total=0; let mut avail=0; let mut free=0; let mut buffers=0; let mut cached=0;
    for line in read("/proc/meminfo").lines() { let mut p=line.split_whitespace(); let k=p.next().unwrap_or("").trim_end_matches(':'); let n=number(p.next().unwrap_or("0")); match k { "MemTotal"=>total=n,"MemAvailable"=>avail=n,"MemFree"=>free=n,"Buffers"=>buffers=n,"Cached"=>cached=n,_=>() } }
    if avail == 0 { avail=free+buffers+cached; } let used=total.saturating_sub(avail);
    format!("{{\"totalMB\":{},\"usedMB\":{},\"availableMB\":{},\"usagePercent\":{:.2}}}", total/1024,used/1024,avail/1024,if total>0 {used as f64*100.0/total as f64} else {0.0})
}
fn network() -> String {
    let mut best: Option<(String,u64,u64)> = None;
    for line in read("/proc/net/dev").lines().skip(2) { if let Some((name,data))=line.split_once(':') { let name=name.trim(); if name=="lo" {continue} let v:Vec<u64>=data.split_whitespace().map(number).collect(); if v.len()>=9 && (v[0]>0 || v[8]>0) && best.is_none() {best=Some((name.to_string(),v[0],v[8]));} } }
    match best { Some((name,rx,tx)) => format!("{{\"interface\":\"{}\",\"ip\":null,\"type\":\"{}\",\"status\":\"connected\",\"rxBytes\":{},\"txBytes\":{},\"rxTotalMB\":{:.2},\"txTotalMB\":{:.2},\"rxSpeedKBps\":0,\"txSpeedKBps\":0}}",json_escape(&name),if name=="wlan0" {"Wi-Fi"} else if name.starts_with("ccmni") {"Mobile Data"} else {"Other"},rx,tx,rx as f64/1048576.0,tx as f64/1048576.0), None => "{\"interface\":null,\"ip\":null,\"type\":\"unknown\",\"status\":\"disconnected\",\"rxBytes\":0,\"txBytes\":0,\"rxTotalMB\":0,\"txTotalMB\":0,\"rxSpeedKBps\":0,\"txSpeedKBps\":0}".into() }
}
fn process_running(want: &str) -> bool {
    fs::read_dir("/proc").map(|entries| entries.flatten().any(|e| { let n=e.file_name().to_string_lossy().to_string(); n.parse::<u32>().is_ok() && (read(&format!("/proc/{}/comm",n)).trim()==want || read(&format!("/proc/{}/cmdline",n)).split('\0').next().unwrap_or("").rsplit('/').next().unwrap_or("")==want) })).unwrap_or(false)
}
fn service_http() -> bool { TcpStream::connect_timeout(&"127.0.0.1:8080".to_socket_addrs().ok().and_then(|mut a|a.next()).unwrap_or_else(||"127.0.0.1:8080".parse().unwrap()),Duration::from_millis(300)).is_ok() }
fn storage() -> String {
    let path=std::env::var("HOME").unwrap_or_else(|_|"/data/data/com.termux/files/home".into());
    let cpath=std::ffi::CString::new(path).ok(); let mut st=std::mem::MaybeUninit::<libc::statvfs>::uninit();
    if let Some(p)=cpath { if unsafe { libc::statvfs(p.as_ptr(),st.as_mut_ptr()) }==0 { let s=unsafe{st.assume_init()}; let total=s.f_blocks as u64*s.f_frsize as u64; let free=s.f_bfree as u64*s.f_frsize as u64; let avail=s.f_bavail as u64*s.f_frsize as u64; let used=total.saturating_sub(free); return format!("{{\"totalGB\":{:.2},\"usedGB\":{:.2},\"availableGB\":{:.2},\"usagePercent\":{:.2}}}",total as f64/1073741824.0,used as f64/1073741824.0,avail as f64/1073741824.0,if total>0 {used as f64*100.0/total as f64}else{0.0}); } }
    "{\"totalGB\":0,\"usedGB\":0,\"availableGB\":0,\"usagePercent\":0}".into()
}
fn metrics() -> String {
    let u=uptime(); let (total,idle)=cpu(); let mut prev=CPU_PREV.lock().unwrap();
    let dt=total.saturating_sub(prev.0); let di=idle.saturating_sub(prev.1); *prev=(total,idle);
    let cpu_usage=if dt>0 { format!("{:.2}",(dt.saturating_sub(di)) as f64*100.0/dt as f64) } else {"0.00".into()};
    let dev=std::env::var("DEVICE_MODEL").unwrap_or_else(|_|"Perangkat umum".into());
    format!("{{\"server\":\"ALTECH HOME SERVER\",\"device\":{{\"model\":\"{}\",\"platform\":\"linux\",\"architecture\":\"{}\",\"nodeVersion\":null,\"cpuCores\":{}}},\"cpu\":{{\"usagePercent\":{}}},\"memory\":{},\"storage\":{},\"uptime\":{{\"seconds\":{},\"formatted\":\"{}d {}h {}m\"}},\"network\":{},\"services\":{{\"nginx\":\"{}\",\"ssh\":\"{}\",\"node\":\"online\",\"cloudflared\":\"{}\"}},\"timestamp\":\"{}\"}}",json_escape(&dev),std::env::consts::ARCH,cpu_count(),cpu_usage,memory(),storage(),u,u/86400,u%86400/3600,u%3600/60,network(),if service_http(){"online"}else{"offline"},if process_running("sshd"){"online"}else{"offline"},if process_running("cloudflared"){"online"}else{"offline"},timestamp())
}
fn reply(mut stream: TcpStream, code: &str, body: &str) {
    let _=write!(stream,"HTTP/1.1 {}\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",code,body.len(),body);
}
fn main() {
    let listener=TcpListener::bind(HOST).expect("Tidak dapat membuka 127.0.0.1:3000");
    eprintln!("ALTECH Monitoring API (Rust) aktif di http://{}/api/metrics",HOST);
    for incoming in listener.incoming() { if let Ok(mut stream)=incoming { let _=stream.set_read_timeout(Some(Duration::from_secs(2))); let mut buf=[0u8;4096]; let n=stream.read(&mut buf).unwrap_or(0); let req=String::from_utf8_lossy(&buf[..n]); let first=req.lines().next().unwrap_or(""); let mut parts=first.split_whitespace(); let method=parts.next().unwrap_or(""); let path=parts.next().unwrap_or("").split('?').next().unwrap_or("");
        if method!="GET" {reply(stream,"405 Method Not Allowed","{\"error\":\"Method not allowed\"}");}
        else if path=="/api/health" { let body=format!("{{\"status\":\"online\",\"service\":\"ALTECH Monitoring API\",\"timestamp\":\"{}\"}}",timestamp()); reply(stream,"200 OK",&body); }
        else if path=="/api/metrics" {reply(stream,"200 OK",&metrics());}
        else {reply(stream,"404 Not Found","{\"error\":\"Endpoint not found\"}");}
    }}
}
