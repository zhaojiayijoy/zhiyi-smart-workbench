/* ============= AI 课堂预演 前端逻辑 ============= */
(function(){
  "use strict";

  const API = window.EduAPI || null;
  const Edu = window.Edu || null;

  const PERSONAS = [
    { id: "novice",     name: "基础薄弱型", avatar: "基", color: "#7A9C88", desc: "跟不上讲解、混淆前置概念、练习中误用概念" },
    { id: "challenger", name: "深度追问型", avatar: "深", color: "#B9885C", desc: "追问概念边界、提出延伸问题、挑战案例成立性" },
    { id: "operator",   name: "操作不熟练型", avatar: "操", color: "#798CA0", desc: "Excel慢、不清楚Word/PPT交付要求、实训漏字段格式" },
  ];

  function $(sel){ return document.querySelector(sel); }
  function $all(sel){ return Array.from(document.querySelectorAll(sel)); }
  function notify(msg){ if (API && typeof API.notify === "function") API.notify(msg); else toast(msg); }
  function esc(value){
    return String(value == null ? "" : value).replace(/[&<>"']/g, function(ch){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[ch];
    });
  }
  function resultItems(value){
    if (Array.isArray(value)) return value;
    return value && Array.isArray(value.items) ? value.items : [];
  }
  function lessonList(courseId){
    if (API && API.lessons && typeof API.lessons.list === "function") {
      return Promise.resolve(API.lessons.list({ project_id: courseId, limit: 1 })).then(resultItems);
    }
    if (API && API.tasks && typeof API.tasks.list === "function") {
      return Promise.resolve(API.tasks.list(courseId, "lesson")).then(resultItems);
    }
    return Promise.resolve([]);
  }
  function rehearsalList(courseId){
    if (API && API.rehearsals && typeof API.rehearsals.list === "function") {
      return Promise.resolve(API.rehearsals.list(courseId));
    }
    return Promise.resolve({ok:false, items:[]});
  }
  function currentCourse(){ return Edu && typeof Edu.getSelectedCourse === "function" ? Edu.getSelectedCourse() : null; }
  function toast(msg){
    const t = document.querySelector(".toast"); if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toast._tm); toast._tm = setTimeout(()=>t.classList.remove("on"), 2500);
  }

  let currentRehearsalId = null;
  let selectedPersonas = new Set(["novice","challenger","operator"]);
  let courseEpoch = 0;
  let initialized = false;

  function initPersonas(){
    const box = $("#rhPersonas"); if (!box) return;
    box.innerHTML = PERSONAS.map(p => {
      const on = selectedPersonas.has(p.id);
      return `<div class="rh-persona ${on?'on':''}" data-pid="${p.id}">
        <div class="avatar" style="background:${p.color}">${p.avatar}</div>
        <div>
          <div class="label">${p.name}</div>
          <div class="desc">${p.desc}</div>
        </div>
      </div>`;
    }).join("");
    $all("#rhPersonas .rh-persona").forEach(el => {
      el.addEventListener("click", () => {
        const pid = el.dataset.pid;
        if (selectedPersonas.has(pid)) selectedPersonas.delete(pid);
        else selectedPersonas.add(pid);
        initPersonas();
      });
    });
  }

  function clearResults(){
    ["#rhTimeline", "#rhRisks", "#rhPatches", "#rhSum", "#rhLessonPkg"].forEach(sel => {
      const el = $(sel); if (!el) return;
      if (sel === "#rhLessonPkg") el.textContent = "尚未生成";
      else el.innerHTML = "";
    });
    const progress = $("#rhProgressWrap"); if (progress) progress.style.display = "none";
    const history = $("#rhHistory"); if (history) history.innerHTML = "";
    currentRehearsalId = null;
  }

  async function initPage(){
    if (initialized) return;
    initialized = true;
    initPersonas();
    await refreshCourse();
  }

  async function refreshCourse(){
    const epoch = ++courseEpoch;
    const c = currentCourse();
    const name = $("#rhCourseName");
    if (name) name.textContent = c ? `${esc(c.name)} · ${esc(c.class||"未分班")}` : "请先选择课程";
    clearResults();
    const historyPromise = loadHistory(c, epoch);
    const lessonPromise = lessonList(c && c.id).then(lessons => {
      if (epoch !== courseEpoch || !c || !$("#rhLessonPkg")) return;
      const first = lessons[0];
      $("#rhLessonPkg").textContent = first ? (first.prompt ? String(first.prompt).slice(0,50) + "…" : "最新备课包") : "尚未生成";
    }).catch(() => {
      if (epoch === courseEpoch && $("#rhLessonPkg")) $("#rhLessonPkg").textContent = "尚未生成";
    });
    await historyPromise;
    await lessonPromise;
  }

  async function loadHistory(course, epoch){
    const box = $("#rhHistory"); if (!box) return;
    const c = course || currentCourse();
    if (!c){ box.innerHTML = '<div class="mini" style="color:var(--text-3)">请先选择课程</div>'; return; }
    try {
      const list = await rehearsalList(c.id);
      if (epoch != null && epoch !== courseEpoch) return;
      if (!list.ok || !list.items.length){ box.innerHTML = '<div class="mini" style="color:var(--text-3)">暂无预演记录</div>'; return; }
      box.innerHTML = list.items.map(r => {
        const time = new Date(r.created_at*1000);
        const m = String(time.getMinutes()).padStart(2,"0");
        const timeStr = `${time.getMonth()+1}/${time.getDate()} ${time.getHours()}:${m}`;
        const rk = (r.summary||{}).riskCount || 0;
        const hk = (r.summary||{}).highRiskCount || 0;
        const tag = r.is_demo ? "演示" : (r.status === "completed" ? "已完成" : (r.status === "running" ? "运行中" : "失败"));
        return `<div class="rh-history-item" data-rid="${r.id}">
          <span class="time">${timeStr}</span>
          <div class="sum"><b>${hk}</b> 高风险 · <b>${rk}</b> 总风险 · ${tag}</div>
        </div>`;
      }).join("");
      $all("#rhHistory .rh-history-item").forEach(el => {
        el.addEventListener("click", () => openRehearsal(parseInt(el.dataset.rid)));
      });
      const last = box.querySelector ? box.querySelector(".rh-history-item") : $("#rhHistory .rh-history-item");
      if (last) await openRehearsal(parseInt(last.dataset.rid), epoch);
    } catch(e){ box.innerHTML = '<div class="mini" style="color:#D98F7A">加载失败</div>'; }
  }

  async function openRehearsal(rid, epoch){
    const r = API && API.rehearsals && typeof API.rehearsals.get === "function"
      ? await API.rehearsals.get(rid)
      : {ok:false};
    if (epoch != null && epoch !== courseEpoch) return;
    if (!r.ok) return notify("预演记录不存在");
    currentRehearsalId = rid;
    renderSession(r.item);
  }

  function renderSession(s){
    // 顶部状态
    const stageCount = (s.timeline||[]).length;
    $("#rhStageCount").textContent = `${stageCount} 个阶段 · 共 ${(s.timeline||[]).reduce((a,b)=>a+(b.minutes||0),0)} 分钟`;
    // 进度
    renderProgress(s);
    // 时间轴
    renderTimeline(s);
    // 风险
    renderRisks(s);
    // 修补
    renderPatches(s);
  }

  function renderProgress(s){
    const wrap = $("#rhProgressWrap");
    const fail = $("#rhFail");
    const stepsBox = $("#rhPsteps");
    const fill = $("#rhProgFill");
    if (s.status === "configuring"){
      wrap.style.display = "none";
      return;
    }
    wrap.style.display = "block";
    if (s.status === "failed"){
      fail.style.display = "block";
      fail.textContent = `运行失败：${s.error || "未知错误"}`;
      fill.style.width = "30%";
      stepsBox.innerHTML = `<div class="pstep done">1. 读取资料</div><div class="pstep">2. 学生画像</div><div class="pstep">3. 模拟反应</div>`;
      return;
    }
    fail.style.display = "none";
    const steps = [
      { t: "读取资料", done: !!s.timeline && s.timeline.length },
      { t: "学生画像", done: (s.personas||[]).length > 0 },
      { t: "模拟反应", done: !!s.events && s.events.length > 0 },
      { t: "风险检查", done: !!s.risks && s.risks.length > 0 },
      { t: "生成修补", done: !!s.patches && s.patches.length > 0 },
    ];
    const doneN = steps.filter(x=>x.done).length;
    const cur = steps.findIndex(x=>!x.done);
    stepsBox.innerHTML = steps.map((st,i)=>{
      let cls = "";
      if (st.done) cls = "done";
      else if (i === cur) cls = "cur";
      return `<div class="pstep ${cls}">${i+1}. ${st.t}</div>`;
    }).join("");
    fill.style.width = `${Math.round(doneN/steps.length*100)}%`;
    if (s.status === "running") fill.style.width = Math.max(fill.style.width.replace("%","")*1, 20) + "%";
  }

  function renderTimeline(s){
    const box = $("#rhTimeline");
    const empty = $("#rhTimelineEmpty");
    const tl = s.timeline || [];
    if (!tl.length){ box.innerHTML=""; empty.style.display="block"; return; }
    empty.style.display = "none";
    const eventsByStage = {};
    (s.events||[]).forEach(e => {
      (eventsByStage[e.stageId] = eventsByStage[e.stageId] || []).push(e);
    });
    const personaMap = {}; PERSONAS.forEach(p=>personaMap[p.id]=p);
    box.innerHTML = tl.map(stage => {
      const evs = eventsByStage[stage.stageId] || [];
      return `<div class="rh-stage">
        <div class="rh-stage-head">
        <span class="rh-stage-name">${esc(stage.name)}</span>
        <span class="rh-stage-min">${esc(stage.minutes||5)} 分钟</span>
        </div>
        ${stage.objective ? `<div class="rh-stage-obj">目标：${esc(stage.objective)}</div>` : ""}
        ${evs.length ? evs.map(e => {
          const p = personaMap[e.personaId] || { name: "?", color: "#8FA094" };
          const etag = ({question:"提问",misconception:"误解",operation_block:"操作卡点",disengagement:"走神",challenge:"追问",time_risk:"时间风险"})[e.eventType] || "事件";
          return `<div class="rh-event">
            <div class="rh-event-head">
              <span class="pchip" style="background:${p.color}22;color:${p.color};border:1px solid ${p.color}44">${esc(p.name)}</span>
              <span class="etag">${esc(etag)}</span>
            </div>
            <q>${esc(e.content)}</q>
            <div class="ev"><b>证据</b>：${esc(e.evidence||"来自模型推断")}</div>
            <div class="ev"><b>影响</b>：${esc(e.teacherRisk||"—")}</div>
            <div class="resp">建议回应：${esc(e.suggestedResponse||"—")}</div>
          </div>`;
        }).join("") : `<div class="mini" style="color:var(--text-3)">本阶段暂无模拟事件</div>`}
      </div>`;
    }).join("");
  }

  function renderRisks(s){
    const box = $("#rhRisks");
    const empty = $("#rhEmpty");
    const sum = $("#rhSum");
    const risks = s.risks || [];
    if (!risks.length){ box.style.display="none"; empty.style.display="block"; sum.innerHTML=""; return; }
    empty.style.display = "none"; box.style.display="block";
    const high = risks.filter(r=>r.level==="high").length;
    const med = risks.filter(r=>r.level==="medium").length;
    const low = risks.filter(r=>r.level==="low").length;
    sum.innerHTML = `
      <div class="rh-sum-chip"><b>${risks.length}</b> 总风险</div>
      ${high ? `<div class="rh-sum-chip high"><b>${high}</b> 高风险</div>` : ""}
      ${med ? `<div class="rh-sum-chip med"><b>${med}</b> 中风险</div>` : ""}
      ${low ? `<div class="rh-sum-chip"><b>${low}</b> 低风险</div>` : ""}
      ${s.summary && s.summary.topWeakKnowledgePoint ? `<div class="rh-sum-chip">最易误解：${esc(s.summary.topWeakKnowledgePoint)}</div>` : ""}
      ${s.summary && s.summary.largestTimeRiskStage ? `<div class="rh-sum-chip">时间压力：${esc(s.summary.largestTimeRiskStage)}</div>` : ""}
    `;
    box.innerHTML = risks.map(r => {
      const levelClass = r.level === "high" ? "high" : (r.level === "medium" ? "medium" : "low");
      const patches = r.patches || [];
      return `<div class="rh-risk">
        <div class="rh-risk-head">
          <span class="rh-risk-level ${levelClass}">${esc(({high:"高",medium:"中",low:"低"})[r.level] || r.level)}</span>
          <span class="rh-risk-title">${esc(r.title)}</span>
        </div>
        <div class="rh-risk-meta"><b>类型</b>：${esc(({knowledge_misconception:"知识误解",teaching_time:"教学时间",objective_coverage:"目标覆盖",activity_participation:"活动参与",training_executability:"实训可执行性",rubric_consistency:"评分标准一致性"})[r.type] || r.type)} · <b>证据</b>：${esc(r.evidence || "—")} · <b>影响</b>：${esc(r.impact || "—")}</div>
        <div class="rh-risk-patches">
          ${patches.map(pid => `<button class="rh-risk-patch-btn" data-pid="${esc(pid)}">关联修补 · ${esc(pid)}</button>`).join("")}
        </div>
      </div>`;
    }).join("");
    // 点击跳转到修补
    $all(".rh-risk-patch-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const pid = btn.dataset.pid;
        $all(".rh-patch").forEach(p => {
          if (p.dataset.patchId === pid){ p.scrollIntoView({behavior:"smooth",block:"center"}); p.classList.add("on"); }
          else p.classList.remove("on");
        });
      });
    });
  }

  function renderPatches(s){
    const box = $("#rhPatches"); if (!box) return;
    const patches = s.patches || [];
    if (!patches.length){ box.innerHTML = '<div class="mini" style="color:var(--text-3)">暂无修补方案</div>'; return; }
    const artMap = {lesson_plan:"教案",ppt:"PPT大纲",exercise:"课堂练习",training_task:"实训任务要求",rubric:"评分量规"};
    box.innerHTML = patches.map(p => {
      const applied = p.status === "applied";
      const rejected = p.status === "rejected";
      const stClass = applied ? "applied" : (rejected ? "rejected" : "");
      const stText = applied ? "已应用" : (rejected ? "已拒绝" : "待处理");
      const isDemo = !!s.is_demo;
      const canApply = !isDemo && !applied && !rejected;
      const canUndo = !isDemo && applied;
      const canReject = !isDemo && !applied && !rejected;
      return `<div class="rh-patch" data-patch-id="${esc(p.patchId)}">
        <div class="rh-patch-head">
          <span class="rh-patch-art">${esc(artMap[p.targetArtifact] || p.targetArtifact)} · ${esc(p.targetSection||"")}</span>
          <span class="rh-patch-status ${stClass}">${esc(stText)}</span>
        </div>
        <div class="rh-patch-reason"><b>为什么需要改：</b>${esc(p.reason||"")}</div>
        <div class="rh-patch-before"><b>改前：</b>${esc(p.before||"—")}</div>
        <div class="rh-patch-after"><b>改后：</b>${esc(p.after||"—")}</div>
        <div class="rh-patch-actions">
          ${canApply ? `<button class="primary" data-action="apply" data-patch="${esc(p.patchId)}">应用修改</button>` : ""}
          ${canReject ? `<button data-action="reject" data-patch="${esc(p.patchId)}">暂不修改</button>` : ""}
          ${canUndo ? `<button data-action="undo" data-patch="${esc(p.patchId)}">撤销本次修改</button>` : ""}
        </div>
      </div>`;
    }).join("");
    // 事件绑定
    box.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-action]"); if (!btn) return;
      const action = btn.dataset.action, pid = btn.dataset.patch;
      btn.disabled = true;
      try {
        const resp = await API.rehearsals.patch(currentRehearsalId, pid, action);
        if (resp.ok){
          notify(action === "apply" ? "已生成备课包 v2 草稿" : (action === "reject" ? "已拒绝" : "已撤销"));
          renderSession(resp.session);
          await loadHistory(currentCourse(), courseEpoch);
        } else { notify("操作失败"); btn.disabled = false; }
      } catch(err){ notify("网络错误："+err.message); btn.disabled=false; }
    });
  }

  async function runRehearsal(){
    const c = window.Edu && Edu.getSelectedCourse ? Edu.getSelectedCourse() : null;
    if (!c) return notify("请先选择课程");
    if (!selectedPersonas.size) return notify("请至少选择一位模拟学生");

    $("#rhRun").disabled = true; $("#rhDemo").disabled = true;
    $("#rhRun").textContent = "正在预演…";

    try {
      const lessons = await lessonList(c.id);
      const first = lessons.length ? lessons[0] : null;
      const body = { courseId: c.id, personas: Array.from(selectedPersonas) };
      if (first) body.lessonPackageId = first.id;

      const resp = await API.rehearsals.create(body);
      if (resp.ok){
        currentRehearsalId = resp.id;
        // 轮询 4 次（每次等待模拟+LLM 可能耗时较长）
        for (let i=0;i<4;i++){
          await new Promise(r=>setTimeout(r, 500));
          const s = await API.rehearsals.get(resp.id);
          if (s.ok && (s.item.status === "completed" || s.item.status === "failed")){
            renderSession(s.item); break;
          }
          if (s.ok) renderSession(s.item);
        }
        await loadHistory(c, courseEpoch);
        if (first) notify("预演完成！已生成备课包 v2 草稿");
        else notify("预演完成（无备课包，使用演示数据）");
      } else { notify("预演失败："+(resp.error||"")); }
    } catch(err){ notify("网络错误："+err.message); }
    $("#rhRun").disabled = false; $("#rhDemo").disabled = false;
    $("#rhRun").textContent = "开始预演";
  }

  async function runDemo(){
    const c = window.Edu && Edu.getSelectedCourse ? Edu.getSelectedCourse() : null;
    if (!c) return notify("请先选择课程");
    $("#rhDemo").disabled = true; $("#rhRun").disabled = true;
    $("#rhDemo").textContent = "生成演示中…";
    try {
      const resp = await API.rehearsals.demo({ courseId: c.id, personas: Array.from(selectedPersonas) });
      if (resp.ok){ await loadHistory(c, courseEpoch); }
    } catch(e){ notify("演示生成失败："+e.message); }
    $("#rhDemo").disabled = false; $("#rhRun").disabled = false;
    $("#rhDemo").textContent = "快速体验演示预演";
  }

  // Demo 路由（简单版：直接 create_demo_rehearsal）
  async function demoRoute(){
    const c = window.Edu && Edu.getSelectedCourse ? Edu.getSelectedCourse() : null;
    if (!c) return notify("请先选择课程");
    $("#rhDemo").disabled = true; $("#rhRun").disabled = true;
    $("#rhDemo").textContent = "生成演示中…";
    try {
      const startedForCourse = c.id;
      const resp = await API.rehearsals.demo({ courseId: c.id, personas: Array.from(selectedPersonas) });
      const latest = currentCourse();
      if (resp.ok && latest && latest.id === startedForCourse){
        currentRehearsalId = resp.id;
        if (resp.id != null) await openRehearsal(resp.id, courseEpoch);
        await loadHistory(latest, courseEpoch);
        notify("演示预演已生成");
      }
    } catch(e){ notify("演示生成失败："+e.message); }
    $("#rhDemo").disabled = false; $("#rhRun").disabled = false;
    $("#rhDemo").textContent = "快速体验演示预演";
  }

  // 事件绑定
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    if (btn.id === "rhRun") runRehearsal();
    else if (btn.id === "rhDemo") demoRoute();
  });

  if (Edu){
    // 等 live.js 初始化完再跑
    if (typeof Edu.onCourseChange === "function") Edu.onCourseChange(refreshCourse);
    document.addEventListener("DOMContentLoaded", initPage);
    setTimeout(initPage, 800);
  } else {
    initPage();
  }
})();
