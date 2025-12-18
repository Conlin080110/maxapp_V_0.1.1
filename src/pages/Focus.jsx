import { useEffect, useMemo, useRef, useState } from "react";
import Page from "../components/Page.jsx";
import ResultCard from "../components/ResultCard.jsx";

function pad(n){ return String(n).padStart(2,"0"); }
function fmt(ms){
  const s = Math.max(0, Math.floor(ms/1000));
  const m = Math.floor(s/60);
  const r = s%60;
  return `${pad(m)}:${pad(r)}`;
}

function startOfDay(d){
  const x = new Date(d);
  x.setHours(0,0,0,0);
  return x;
}
function startOfWeek(d){
  // Monday-start week
  const x = startOfDay(d);
  const day = x.getDay(); // 0 Sun .. 6 Sat
  const diff = (day === 0 ? -6 : 1 - day);
  x.setDate(x.getDate() + diff);
  return x;
}

export default function Focus(){
  const LS_SETTINGS = "maxapp_focus_settings_v2";
  const LS_LOGS = "maxapp_focus_logs_v2";

  const [workMin, setWorkMin] = useState("25");
  const [restMin, setRestMin] = useState("5");
  const [subject, setSubject] = useState("공부");
  const [blockUi, setBlockUi] = useState(true); // in-app "방해금지" 안내 UI
  const [wakeLock, setWakeLock] = useState(false);

  const [phase, setPhase] = useState("ready"); // ready | work | rest
  const [remaining, setRemaining] = useState(0);
  const [running, setRunning] = useState(false);

  const intervalRef = useRef(null);
  const startedAtRef = useRef(0);
  const phaseRef = useRef("ready");
  const wakeLockRef = useRef(null);

  const [logs, setLogs] = useState([]);

  useEffect(()=>{
    try{
      const s = JSON.parse(localStorage.getItem(LS_SETTINGS) || "null");
      if (s){
        if (typeof s.workMin === "string") setWorkMin(s.workMin);
        if (typeof s.restMin === "string") setRestMin(s.restMin);
        if (typeof s.subject === "string") setSubject(s.subject);
        if (typeof s.blockUi === "boolean") setBlockUi(s.blockUi);
        if (typeof s.wakeLock === "boolean") setWakeLock(s.wakeLock);
      }
    }catch{}
    try{
      const l = JSON.parse(localStorage.getItem(LS_LOGS) || "[]");
      if (Array.isArray(l)) setLogs(l);
    }catch{}
  },[]);

  useEffect(()=>{
    try{
      localStorage.setItem(LS_SETTINGS, JSON.stringify({ workMin, restMin, subject, blockUi, wakeLock }));
    }catch{}
  },[workMin, restMin, subject, blockUi, wakeLock]);

  useEffect(()=>{
    try{ localStorage.setItem(LS_LOGS, JSON.stringify(logs)); }catch{}
  },[logs]);

  async function enableWakeLock(){
    try{
      if (!("wakeLock" in navigator)) return;
      wakeLockRef.current = await navigator.wakeLock.request("screen");
    }catch{}
  }
  async function disableWakeLock(){
    try{
      if (wakeLockRef.current){
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    }catch{}
  }

  function clearIntervalSafe(){
    if (intervalRef.current){
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }

  function stop(){
    clearIntervalSafe();
    setRunning(false);
    setPhase("ready");
    phaseRef.current = "ready";
    setRemaining(0);
    startedAtRef.current = 0;
    if (wakeLock) disableWakeLock();
  }

  function startWork(){
    const wm = Math.max(1, parseInt(workMin||"0",10) || 25);
    setPhase("work");
    phaseRef.current = "work";
    setRemaining(wm*60*1000);
    startedAtRef.current = Date.now();
    setRunning(true);
    if (wakeLock) enableWakeLock();
  }
  function startRest(){
    const rm = Math.max(1, parseInt(restMin||"0",10) || 5);
    setPhase("rest");
    phaseRef.current = "rest";
    setRemaining(rm*60*1000);
    startedAtRef.current = Date.now();
    setRunning(true);
  }

  function addLog(entry){
    setLogs(prev=>{
      const next = [entry, ...prev].slice(0, 300);
      return next;
    });
  }

  function tick(){
    const phaseNow = phaseRef.current;
    if (phaseNow === "ready") return;

    const targetMs = phaseNow === "work"
      ? Math.max(1, parseInt(workMin||"0",10) || 25) * 60 * 1000
      : Math.max(1, parseInt(restMin||"0",10) || 5) * 60 * 1000;

    const elapsed = Date.now() - startedAtRef.current;
    const left = Math.max(0, targetMs - elapsed);
    setRemaining(left);

    if (left <= 0){
      if (phaseNow === "work"){
        addLog({
          id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
          type: "work",
          subject: subject?.trim() || "집중",
          minutes: Math.round(targetMs/60000),
          endedAt: Date.now(),
        });
        startRest();
      }else{
        startWork();
      }
    }
  }

  function start(){
    if (running) return;
    startWork();
    clearIntervalSafe();
    intervalRef.current = setInterval(tick, 250);
  }

  useEffect(()=>{
    return ()=>{
      clearIntervalSafe();
      disableWakeLock();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  const stats = useMemo(()=>{
    const now = new Date();
    const sod = startOfDay(now).getTime();
    const sow = startOfWeek(now).getTime();
    let todayMin = 0, weekMin = 0, todaySessions = 0, weekSessions = 0;

    for (const l of logs){
      const t = l.endedAt || 0;
      if (t >= sod){
        todayMin += Number(l.minutes||0);
        if (l.type === "work") todaySessions += 1;
      }
      if (t >= sow){
        weekMin += Number(l.minutes||0);
        if (l.type === "work") weekSessions += 1;
      }
    }
    return { todayMin, weekMin, todaySessions, weekSessions };
  },[logs]);

  function deleteLog(id){
    setLogs(prev=>prev.filter(x=>x.id!==id));
  }
  function clearLogs(){
    if (!confirm("집중 기록을 모두 삭제할까요?")) return;
    setLogs([]);
  }

  const dndSteps = (
    <div className="muted" style={{ lineHeight: 1.5 }}>
      <div style={{ marginBottom: 8 }}>집중 중엔 <b>휴대폰 방해금지(DND)</b>를 켜두면 체감이 확 좋아져.</div>
      <div>• Android: 상단바 내리기 → <b>방해금지</b> 켜기</div>
      <div>• 또는 설정 → 소리/진동 → 방해금지</div>
      <div style={{ marginTop: 8 }}>※ 웹앱은 시스템 알림을 직접 차단할 권한이 없어서, <b>안내 UI</b>로 도와주는 방식이야.</div>
    </div>
  );

  return (
    <Page title="집중 모드" subtitle="공부/운동용 기록 + 오늘/주간 통계">
      {phase !== "ready" && blockUi && (
        <div className="card" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="sectionTitle">집중 중 (방해금지 추천)</div>
          {dndSteps}
        </div>
      )}

      <div className="grid">
        <div className="card">
          <div className="sectionTitle">설정</div>

          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 220px" }}>
              <div className="muted">과목/운동 이름</div>
              <input value={subject} onChange={(e)=>setSubject(e.target.value)} placeholder="예: 수학 / 유산소" />
            </div>

            <div style={{ width: 120 }}>
              <div className="muted">집중(분)</div>
              <input inputMode="numeric" value={workMin} onChange={(e)=>setWorkMin(e.target.value)} />
            </div>

            <div style={{ width: 120 }}>
              <div className="muted">휴식(분)</div>
              <input inputMode="numeric" value={restMin} onChange={(e)=>setRestMin(e.target.value)} />
            </div>
          </div>

          <div className="row" style={{ gap: 10, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <label className="chip" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={blockUi} onChange={(e)=>setBlockUi(e.target.checked)} />
              <span>방해금지 안내 UI</span>
            </label>

            <label className="chip" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={wakeLock} onChange={(e)=>setWakeLock(e.target.checked)} />
              <span>화면 꺼짐 방지</span>
            </label>

            <button className="copyBtn" type="button" onClick={clearLogs}>기록 삭제</button>
          </div>
        </div>

        <div className="card">
          <div className="sectionTitle">통계</div>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <div className="statBox">
              <div className="muted">오늘 집중(분)</div>
              <div className="bigNumber">{stats.todayMin}</div>
              <div className="muted">세션 {stats.todaySessions}회</div>
            </div>
            <div className="statBox">
              <div className="muted">이번 주(월~) 집중(분)</div>
              <div className="bigNumber">{stats.weekMin}</div>
              <div className="muted">세션 {stats.weekSessions}회</div>
            </div>
          </div>
        </div>
      </div>

      <ResultCard
        title={phase === "ready" ? "준비 완료" : phase === "work" ? "집중(Work)" : "휴식(Rest)"}
        sub={phase === "ready" ? "시작을 누르면 집중(Work)부터" : `남은 시간 ${fmt(remaining)}`}
        right={
          <div style={{ display: "flex", gap: 8 }}>
            {phase === "ready" ? (
              <button className="copyBtn" onClick={start} type="button">시작</button>
            ) : (
              <button className="copyBtn" onClick={stop} type="button">중지</button>
            )}
          </div>
        }
      />

      <div className="card">
        <div className="sectionTitle">집중 기록</div>
        <div className="muted" style={{ marginBottom: 10 }}>
          집중(Work) 타이머가 끝날 때마다 자동 저장돼.
        </div>

        {logs.length === 0 ? (
          <div className="muted">아직 기록이 없어. 집중을 한 번 끝내면 여기 쌓여!</div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {logs.slice(0, 30).map((l)=>(
              <div key={l.id} className="row" style={{ justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{l.subject || "집중"} · {l.minutes}분</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {new Date(l.endedAt).toLocaleString()}
                  </div>
                </div>
                <button className="copyBtn" type="button" onClick={()=>deleteLog(l.id)}>삭제</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
