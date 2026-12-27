/* Paired JSON input is kept in this panel only. No storage or API requests. */
'use strict';
globalThis.IDDiffUI = function ({
  $, t, node, button, icon, label, digits, message, createEditor, bytes, readFile,
  modal, dialog, copy, toast, syncAddress, inspected, active, scope
}) {
  const { analyze, diff, limits, format, ScanError } = IDLens;
  const sides = ['before','after'];
  const kinds = ['rounded','overflow','type','changed','removed','added'];
  const list = $('diff-list'), first = $('diff-first'), filters = $('diff-kinds');
  const inputs = {};
  let slug = '', visited = false, timer, result;

  // Keep separate revisions for slow file reads. An edit in one pane must not
  // discard an in-flight file read in the other pane.
  for (const side of sides) {
    const input = $(side), file = $('file-'+side);
    const pane = inputs[side] = {
      input, editor:createEditor(input), revision:0, origin:'empty', name:''
    };
    $('open-'+side).onclick = ()=>file.click();
    file.onchange = ()=>{ openFile(side,file.files[0]); file.value = ''; };
    $('clear-'+side).onclick = ()=>{
      assign({[side]:{text:'',origin:'empty'}});
      input.focus();
    };
    input.oninput = ()=>{
      pane.revision++;
      pane.origin = 'edited';
      pane.name = slug = '';
      scope.forget();
      if (side === 'before') markSnapshotOld();
      input.classList.remove('layered');
      input.previousElementSibling.replaceChildren();
      $(side+'-name').textContent = $(side+'-name').title = '';
      $(side+'-status').textContent = t('checking');
      $(side+'-status').className = 'status';
      $('clear-'+side).disabled = !input.value;
      if (side === 'before') $('simulate').disabled = true;
      clearResults();
      syncAddress();
      clearTimeout(timer);
      timer = setTimeout(refresh,150);
    };
  }

  function markSnapshotOld() {
    if (inputs.after.origin === 'simulated') inputs.after.origin = 'earlierSimulation';
  }
  function assign(values, sample = '') {
    if (values.before && !values.after) markSnapshotOld();
    for (const [side,{text,origin,name}] of Object.entries(values)) {
      const pane = inputs[side];
      pane.revision++;
      pane.name = name || '';
      pane.origin = origin;
      pane.input.value = text;
      pane.input.setSelectionRange(0,0);
      pane.input.scrollTop = pane.input.scrollLeft = 0;
    }
    slug = sample;
    if (sample) scope.set();
    else scope.forget();
    refresh();
    syncAddress();
  }
  function replace(values, sample) {
    const protect = Object.keys(values).some(side=>{
      const {input,origin} = inputs[side];
      return input.value && input.value !== values[side].text &&
        !['example','simulated','earlierSimulation'].includes(origin);
    });
    if (!protect) return assign(values,sample);
    // A hash navigation may already have changed the URL. Keep the current
    // document link until the replacement is explicitly accepted.
    syncAddress();
    const target = t(values.before && values.after ? 'bothSides' : Object.keys(values)[0]);
    const actions = node('div','row');
    actions.append(button(t('cancel'),()=>dialog.close()),button(t('replace'),()=>{
      dialog.close();
      assign(values,sample);
    },'primary'));
    modal(t('replaceTitle',target),node('p','',t('replaceBody')),actions);
  }
  function example(i) {
    const sample = IDDiffCases[i];
    replace({
      before:{text:sample.before,origin:'example'},
      after:{text:sample.after,origin:'example'}
    },sample.slug);
  }
  function receive(text, name) {
    replace({before:{text,name,origin:'import'}});
  }
  async function openFile(side,file) {
    if (!file) return;
    const pane = inputs[side], revision = ++pane.revision;
    try {
      const text = await readFile(file);
      if (!active() || revision !== pane.revision) return;
      replace({[side]:{text,name:file.name,origin:'file'}});
    } catch (e) {
      if (revision === pane.revision) toast(t(e.message === 'INPUT_LIMIT' ? 'INPUT_LIMIT' : 'fileError'));
    }
  }
  function show(initialCase) {
    const current = inspected();
    $('use-inspected').disabled = !current.text;
    for (const side of sides) inputs[side].input.placeholder = t(side+'Paste');
    if (visited) return refresh();
    visited = true;
    const i = initialCase ?? IDDiffCases.findIndex(c=>c.slug === current.slug);
    if (i >= 0) example(i);
    else receive(current.text,current.name);
  }

  $('use-inspected').onclick = ()=>{
    const {text,name} = inspected();
    receive(text,name);
  };
  $('simulate').onclick = ()=>{
    const raw = inputs.before.input.value;
    // Reject duplicate keys before native parsing can silently discard one.
    // Compact first so indentation cannot expand deeply nested input unboundedly.
    try {
      analyze(raw);
      const compact = JSON.stringify(JSON.parse(raw.replace(/^\uFEFF/,'')));
      if (compact.length > limits.chars) return toast(t('INPUT_LIMIT'));
      let text = compact;
      try { text = format(compact); }
      catch (e) { if (e.code !== 'INPUT_LIMIT') throw e; }
      replace({after:{text,origin:'simulated'}});
    } catch (e) {
      if (!(e instanceof ScanError)) throw e;
      toast(t(e.code));
    }
  };

  // The analyzer only exposes raw numeric strings and scalar literals. Never
  // reconstruct hidden values from offsets, even for the clipboard fallback.
  function display(entry) {
    if (!entry) return t('absent');
    return entry.raw ?? t('hiddenType',entry.type);
  }
  function compact(value,limit = 150) {
    if (value.length <= limit) return value;
    return value.slice(0,limit/2) + '…' + value.slice(-limit/2);
  }
  function sideButton(change,side) {
    const entry = change[side], other = change[side === 'before' ? 'after' : 'before'];
    const box = entry ? button('',()=>inputs[side].editor.jump(entry),'origin delta-value')
      : node('div','origin delta-value absent');
    const caption = node('span','place');
    caption.append(node('span','',t(side)));
    if (entry) {
      const location = t('location',entry.line,entry.column);
      caption.append(node('span','',location));
      label(box,[t(side),compact(change.path),location,compact(display(entry))].join(' · '));
    }
    const value = compact(display(entry));
    const text = entry?.raw != null ? digits(value,other?.raw == null ? undefined : compact(other.raw))
      : node('code','digits redacted',value);
    box.append(caption,text);
    return box;
  }
  function changeRow(change) {
    const row = node('article','finding delta '+change.kind);
    const head = node('h3','delta-field');
    const path = node('code','',change.path);
    path.dir = 'ltr';
    head.append(node('span','kind',t('diff_'+change.kind)),path);
    row.append(head,sideButton(change,'before'),icon('arrow'),sideButton(change,'after'));
    return row;
  }
  function renderList(kind = 'all') {
    list.replaceChildren();
    for (const b of filters.children) b.setAttribute('aria-pressed',String(b.dataset.kind === kind));
    const rows = kind === 'all' ? result.changes : result.changes.filter(c=>c.kind === kind);
    let shown = 0;
    function more() {
      const end = Math.min(shown+25,rows.length);
      const fragment = document.createDocumentFragment();
      while (shown < end) fragment.append(changeRow(rows[shown++]));
      if (shown < rows.length) fragment.append(button(t('showMore'),e=>{
        const previous = e.currentTarget.previousElementSibling;
        e.currentTarget.remove();
        more();
        previous.nextElementSibling.querySelector('button')?.focus({preventScroll:true});
      }));
      list.append(fragment);
    }
    more();
  }
  function summary(stats) {
    return stats.compared === 1 ? t('diffOne') : t('diffTotal',stats.compared);
  }
  function renderResults() {
    const {stats,changes} = result;
    $('diff-count').hidden = false;
    $('diff-count').textContent = stats.changes;
    $('diff-summary').textContent = summary(stats);
    $('diff-report').disabled = false;
    const notes = [t('diffScope')];
    if (stats.rounded || stats.overflow) notes.push(t('diffCause'));
    if (inputs.after.origin === 'earlierSimulation') notes.unshift(t('simulationOutdated'));
    notes.push(t('diffPrivacy'));
    $('diff-note').textContent = notes.join(' ');
    $('diff-note').hidden = false;
    if (!changes.length) {
      message('success','check',t(stats.compared ? 'diffClean' : 'diffNoPaths'),
        t(stats.compared ? 'diffCleanBody' : 'diffScope'),null,list);
      return;
    }
    first.hidden = false;
    first.querySelector('code').textContent = changes[0].path;
    label(first,t('firstChange')+' · '+changes[0].path);
    const used = kinds.filter(k=>stats[k]);
    if (used.length > 1) {
      for (const k of ['all',...used]) {
        const b = button(t(k === 'all' ? 'allChanges' : 'diff_'+k),()=>renderList(k));
        b.dataset.kind = k;
        b.append(node('span','',k === 'all' ? stats.changes : stats[k]));
        filters.append(b);
      }
      filters.hidden = false;
    }
    renderList();
  }
  first.onclick = ()=>{
    const change = result.changes[0];
    const side = change.before ? 'before' : 'after';
    inputs[side].editor.jump(change[side]);
  };
  $('diff-report').onclick = ()=>{
    const {stats,changes} = result;
    const lines = ['ID Lens · '+t('diffMode'),summary(stats)+' · '+t('diffTitle')+' '+stats.changes,t('diffScope')];
    if (scope.value) lines.push(t('scope')+'  '+scope.value);
    if (stats.rounded || stats.overflow) lines.push(t('diffCause'));
    if (inputs.after.origin === 'earlierSimulation') lines.push(t('simulationOutdated'));
    if (changes.length) {
      lines.push(t('firstChange')+'  '+changes[0].path);
      lines.push(kinds.filter(k=>stats[k]).map(k=>t('diff_'+k)+' '+stats[k]).join(' · '));
    }
    for (const change of changes) {
      lines.push('',change.path+'  ('+t('diff_'+change.kind)+')');
      for (const side of sides) {
        const entry = change[side];
        const location = entry ? '  '+t('location',entry.line,entry.column) : '';
        lines.push('  '+t(side)+location+'  '+display(entry));
      }
    }
    copy(lines.join('\n'),t('diffCopied'));
  };

  function clearResults() {
    result = null;
    list.replaceChildren();
    filters.replaceChildren();
    $('diff-report').disabled = true;
    $('diff-summary').textContent = '';
    $('diff-count').hidden = first.hidden = filters.hidden = $('diff-note').hidden = true;
    first.querySelector('code').textContent = '';
    first.removeAttribute('title');
    first.removeAttribute('aria-label');
  }
  function validate(pane) {
    if (pane.scanned === pane.revision) return;
    const raw = pane.input.value;
    pane.error = pane.analysis = null;
    pane.scanned = pane.revision;
    pane.empty = !raw || (raw.length <= limits.chars && /^[\t\r\n ]*$/.test(raw));
    if (pane.empty) return;
    try { pane.analysis = analyze(raw,{tokens:raw.length < 240000}); }
    catch (e) {
      if (!(e instanceof ScanError)) throw e;
      pane.error = e;
    }
  }
  function hide() {
    clearTimeout(timer);
    for (const side of sides) inputs[side].revision++;
  }
  function filter(typing) {
    clearTimeout(timer);
    clearResults();
    if (typing) timer = setTimeout(refresh,120);
    else refresh();
  }
  function refresh() {
    if (!active()) return;
    clearTimeout(timer);
    clearResults();
    scope.valid();
    let pathError;
    if (scope.value) {
      try { IDLens.validateScope(scope.value); }
      catch (e) {
        if (!(e instanceof ScanError) || e.code !== 'INVALID_SCOPE') throw e;
        pathError = e;
      }
    }
    for (const side of sides) validate(inputs[side]);
    const missing = sides.filter(side=>inputs[side].empty);
    const errors = {before:inputs.before.error,after:inputs.after.error};
    $('simulate').disabled = inputs.before.empty || Boolean(errors.before);
    if (!missing.length && !errors.before && !errors.after && !pathError) {
      try { result = diff(inputs.before.input.value,inputs.after.input.value,{scope:scope.value}); }
      catch (e) {
        if (!(e instanceof ScanError) || !sides.includes(e.side)) throw e;
        errors[e.side] = e;
      }
    }
    for (const side of sides) {
      const {input,editor,name,origin,analysis,empty} = inputs[side];
      const problem = errors[side];
      const info = name || (['example','simulated','earlierSimulation'].includes(origin) ? t(origin) : '');
      $(side+'-name').textContent = $(side+'-name').title = info;
      $('clear-'+side).disabled = !input.value;
      $(side+'-size').textContent = bytes(new Blob([input.value]).size);
      $(side+'-status').className = 'status ' + (problem ? 'bad' : empty ? '' : 'ok');
      $(side+'-status').textContent = t(problem ? 'invalid' : empty ? 'empty' : 'valid');
      const entries = result ? result.changes.map(c=>c[side]).filter(Boolean) : [];
      editor.paint(input.value,analysis,entries);
      editor.locate();
      if (problem) {
        const {line,column,offset,code} = problem;
        const jump = ()=>editor.jump({start:offset,end:offset+1,line,column});
        message('','warning',t('diffInvalid',t(side)),t(code),button(t('location',line,column),jump),list);
      }
    }
    if (errors.before || errors.after) return;
    if (pathError) return message('','warning',...scope.problem(pathError.code,pathError.offset),list);
    if (result) {
      if (scope.value && !result.stats.compared) return message('','warning',...scope.problem('NO_DIFF_MATCH'),list);
      if (!scope.value) scope.suggest(result.changes.map(c=>c.path));
      return renderResults();
    }
    const both = missing.length === 2;
    const title = both ? t('diffReady') : t('diffWaiting',t(missing[0]));
    const body = t(both ? 'needBoth' : missing[0] === 'before' ? 'needBefore' : 'needAfter');
    message('blank','split',title,body,both ? button(t('tryIt'),()=>example(0)) : null,list);
  }

  return { show, hide, filter, example, receive, file:openFile, get slug() { return slug; } };
};
