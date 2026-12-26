(() => {
  'use strict';
  const { analyze, quoteUnsafe, format, limits } = window.IDLens;
  const $ = id => document.getElementById(id);
  const source = $('source'), dialog = $('dialog'), list = $('list');
  const examples = window.IDCases;
  const demo = document.getElementById('demo-repo');
  const compare = document.getElementById('demo-compare');
  const paths = {
    inspect:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
    split:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M12 4v16M6 8h3m6 0h3M6 12h3m6 0h3',
    run:'M7 4 20 12 7 20Z', import:'M3 5h18v14H3z M7 9l3 3-3 3m6 0h4',
    locate:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v6m0 10v6M1 12h6m10 0h6',
    arrow:'M3 12h18m-6-6 6 6-6 6',
    shield:'M12 3 4 6v5c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6z M8.5 12l2.5 2.5 4.5-5',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.8 2.4Q12 12.6 12 14M12 17h.01',
    moon:'M20.7 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.7 14Z',
    sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19',
    folder:'M3 18V6q0-2 2-2h5l2 3h7q2 0 2 2v1M3 19l2.6-8h16L19 20H5q-2 0-2-2',
    copy:'M9 8h10a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H10a2 2 0 0 1-2-2V9z M5 16H4a1 1 0 0 1-1-1V4q0-1 1-1h11q1 0 1 1v1',
    flask:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
    down:'M6 9l6 6 6-6', close:'M6 6l12 12M6 18 18 6',
    quote:'M4 6h6v6c0 4-2 6-5 6m-1-12v6h6M14 6h6v6c0 4-2 6-5 6m-1-12v6h6',
    braces:'M9 3H8Q6 3 6 5v4q0 3-3 3 3 0 3 3v4q0 2 2 2h1M15 3h1q2 0 2 2v4q0 3 3 3-3 0-3 3v4q0 2-2 2h-1',
    format:'M4 5h16M9 10h11M9 15h9M4 20h12M3 10l2 2-2 2',
    trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    network:'M2 12h4l3-8 5 16 3-8h5',
    collision:'M3 5h3c6 0 4 7 10 7h5m-4-4 4 4-4 4M3 19h3c6 0 4-7 10-7',
    warning:'M10 4 2 18q-1 2 2 2h16q3 0 2-2L14 4q-2-3-4 0z M12 9v4m0 3h.01',
    check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6'
  };
  const svgNS = 'http://www.w3.org/2000/svg';
  function icon(name) {
    const svg = document.createElementNS(svgNS,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const p = document.createElementNS(svgNS,'path');
    for (const [k,v] of Object.entries({d:paths[name],fill:'none',stroke:'currentColor',
      'stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round'})) p.setAttribute(k,v);
    svg.append(p);
    return svg;
  }
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function button(label, fn, cls = '', symbol) {
    const b = node('button',cls,label);
    if (symbol) b.prepend(icon(symbol));
    b.addEventListener('click',fn);
    return b;
  }
  function label(el, name) {
    el.title = name;
    el.setAttribute('aria-label',name);
  }
  const params = new URLSearchParams(location.search);
  const preferred = params.get('lang');
  let starting = true, comparing = false, inspectSlug = '', explicitLang = Boolean(preferred);
  let lang = /^zh/i.test(preferred || navigator.language) ? 1 : 0;
  const t = (key,...args) => IDStrings[key][lang].replace(/\{(\d+)\}/g,(_,i) => args[i]);
  let dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  function theme() {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme').replaceChildren(icon(dark ? 'sun' : 'moon'));
  }
  function localize() {
    document.documentElement.lang = lang ? 'zh-CN' : 'en';
    document.title = 'ID Lens · ' + t('tag');
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-tip]').forEach(el => label(el,t(el.dataset.tip)));
    $('lang').textContent = lang ? 'EN' : '中文';
    label($('lang'),lang ? 'English' : '简体中文');
    source.placeholder = t('paste');
    const cases = comparing ? IDDiffCases : examples;
    $('sample-menu').replaceChildren(...cases.map((example,i) =>
      button(lang ? example.zh : example.en,() => comparing ? diffView.example(i) : loadExample(i),'','braces')));
  }
  let model, problem, timer, toastTimer, serial = 0, rendered = 0;
  function toast(message) {
    const el = $('toast');
    clearTimeout(toastTimer);
    el.textContent = message;
    el.hidden = false;
    toastTimer = setTimeout(() => { el.hidden = true; },2600);
  }
  function modal(title,...elements) {
    $('dialog-title').textContent = title;
    $('dialog-body').replaceChildren(...elements);
    if (!dialog.open) dialog.showModal();
  }
  async function copy(text, notice = t('copied')) {
    try {
      await navigator.clipboard.writeText(text);
      if (dialog.open) dialog.close();
      toast(notice);
    } catch {
      const area = node('textarea');
      area.readOnly = true;
      area.spellcheck = false;
      area.setAttribute('aria-label',t('copy'));
      area.value = text;
      modal(t('copy'),node('p','',t('manual')),area);
      area.focus();
      area.select();
    }
  }
  function loadExample(i) {
    const { raw, slug } = examples[i];
    if (compare) compare.dataset.slug = slug;
    load(format(raw),slug+'.json',true);
  }
  // Only link known sample slugs. Never encode user input, paths or filenames.
  function syncAddress() {
    if (!demo || starting) return;
    const query = new URLSearchParams();
    if (comparing) query.set('mode','diff');
    if (explicitLang) query.set('lang',lang ? 'zh' : 'en');
    const slug = comparing ? diffView.slug : inspectSlug;
    const path = location.pathname + (query.size ? '?' + query : '') + (slug ? '#' + slug : '');
    if (path !== location.pathname + location.search + location.hash) history.replaceState(null,'',path);
  }
  function load(text, name, example = false) {
    serial++;
    source.value = text;
    source.setSelectionRange(0,0);
    source.scrollTop = source.scrollLeft = 0;
    $('input-title').textContent = name;
    $('input-title').title = name;
    $('sample-label').hidden = !example;
    inspectSlug = example ? name.slice(0,-5) : '';
    scan();
    syncAddress();
  }

  function createEditor(input) {
    const section = input.closest('.source');
    const mirror = section.querySelector('.codebox pre');
    const gutter = section.querySelector('.gutter pre');
    const cursor = section.querySelector('.cursor-pos');
    function locate() {
      const start = input.selectionStart;
      const before = input.value.slice(0,start);
      const row = before.split('\n').length;
      cursor.textContent = t('location',row,start-before.lastIndexOf('\n'));
    }
    function scrollCode() {
      mirror.scrollTop = input.scrollTop;
      mirror.scrollLeft = input.scrollLeft;
      gutter.style.transform = 'translateY(' + -input.scrollTop + 'px)';
    }
    function jump(entry) {
      input.focus({preventScroll:true});
      input.setSelectionRange(entry.start,entry.end);
      const style = getComputedStyle(input);
      input.scrollTop = (entry.line - 1) * parseFloat(style.lineHeight) - input.clientHeight * .4;
      const context = document.createElement('canvas').getContext('2d');
      context.font = style.fontSize + ' ' + style.fontFamily;
      const prefix = input.value.slice(entry.start - entry.column + 1,entry.start).replace(/\t/g,'  ');
      input.scrollLeft = Math.max(0,context.measureText(prefix).width - input.clientWidth * .25);
      const rect = input.getBoundingClientRect();
      if (rect.bottom > innerHeight || rect.top < 0) input.scrollIntoView({block:'center'});
      locate();
      scrollCode();
    }
    // Editable text stays intact. Only the non-interactive mirror is styled.
    function paint(text, analysis, changed) {
      mirror.replaceChildren();
      const lines = text.split('\n',16001).length;
      const highlight = analysis?.tokens?.length <= 18000 && text.length < 240000;
      input.classList.toggle('layered',highlight);
      const strong = new Set(), marked = new Set();
      if (changed) {
        for (const entry of changed) {
          strong.add(entry.start);
          marked.add(entry.line);
        }
      } else for (const group of analysis?.findings || []) {
        for (const e of group.entries) {
          if (group.kind === 'collision') strong.add(e.start);
          marked.add(e.line);
        }
      }
      gutter.replaceChildren();
      if (lines <= 16000) {
        const frag = document.createDocumentFragment();
        for (let i=1;i<=lines;i++) frag.append(marked.has(i) ? node('span','marked',i) : String(i),'\n');
        gutter.append(frag);
      }
      if (highlight) {
        const fragment = document.createDocumentFragment();
        let end = 0;
        for (const tok of analysis.tokens) {
          const accent = strong.has(tok.start);
          if (!accent && !['key','number','string','literal'].includes(tok.type)) continue;
          const risk = accent ? (changed ? ' difference' : ' clash') : tok.change && !changed ? ' risk' : '';
          fragment.append(text.slice(end,tok.start),node('span',tok.type+risk,text.slice(tok.start,tok.end)));
          end = tok.end;
        }
        fragment.append(text.slice(end),'\n');
        mirror.append(fragment);
      }
      syncMirror();
    }
    function syncMirror() {
      mirror.style.width = input.clientWidth+'px';
      mirror.style.height = input.clientHeight+'px';
      scrollCode();
    }
    input.addEventListener('scroll',scrollCode);
    input.addEventListener('selectionchange',locate);
    new ResizeObserver(syncMirror).observe(input);
    return {jump, paint, locate};
  }
  const {jump, paint, locate} = createEditor(source);
  function digits(raw, target) {
    const code = node('code','digits');
    let common = 0;
    if (target !== undefined) while (common < raw.length && raw[common] === target[common]) common++;
    if (common && common < raw.length) code.append(raw.slice(0,common),node('strong','',raw.slice(common)));
    else code.textContent = raw;
    return code;
  }
  function connector(merge) {
    const svg = document.createElementNS(svgNS,'svg');
    svg.setAttribute('class','connector');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('viewBox','0 0 60 100');
    svg.setAttribute('preserveAspectRatio','none');
    const path = document.createElementNS(svgNS,'path');
    path.setAttribute('d',(merge ? 'M3 23H12C30 23 23 50 40 50H55 M3 77H12C30 77 23 50 40 50' : 'M5 50H55') +
      (merge ? ' M48 46L55 50 48 54' : ' M48 43L55 50 48 57'));
    path.setAttribute('fill','none');
    path.setAttribute('stroke','currentColor');
    path.setAttribute('stroke-width','1.6');
    path.setAttribute('vector-effect','non-scaling-stroke');
    svg.append(path);
    return svg;
  }
  function finding(group) {
    const {kind, entries, value, stored} = group;
    const box = node('article','finding '+kind);
    const head = node('div','title-row');
    const mark = node('span','mark');
    mark.append(icon(kind === 'collision' ? 'collision' : 'warning'));
    head.append(mark,node('h3','',t(kind)),node('span','gap'),
      node('span','kind',entries.length === 1 ? t('occurrence') : t('occurrences',entries.length)));
    const diagram = node('div','diagram');
    const origins = node('div','entries');
    const samples = kind === 'collision' ? [entries[0],entries[group.second]] : [entries[0]];
    for (const e of samples) {
      const origin = button('',()=>jump(e),'origin');
      const place = node('div','place');
      const path = node('code','',e.path);
      place.append(path,node('span','',t('line',e.line)));
      origin.append(place,digits(e.raw,value));
      label(origin,e.path+' · '+t('at',e.line)+' · '+e.raw);
      origins.append(origin);
    }
    const output = node('div','output');
    output.append(digits(value));
    diagram.append(node('div','caption',t('raw')),node('div','caption',t('js')),origins,
      connector(samples.length === 2),output);
    box.append(head,node('p','description',t(kind+'Text',group.distinct)),diagram);
    if (stored && stored !== value) {
      const exact = node('div','exact',t('exact'));
      exact.append(node('code','',stored));
      box.append(exact);
    }
    const details = node('details','detail');
    const summary = node('summary','',entries.length > samples.length ?
      t('more',entries.length-samples.length) : t('why'));
    summary.prepend(icon('down'));
    details.append(summary,node('p','',stored ? t('explanation') : t('nonfinite')));
    let shown = 0;
    function more() {
      const end = Math.min(shown+25,entries.length);
      for (;shown<end;shown++) {
        const e = entries[shown];
        const row = button('',()=>jump(e),'trace');
        row.append(node('span','',t('line',e.line)),node('code','',e.path),node('code','',e.raw),node('span','',t(e.change)));
        details.append(row);
      }
      if (shown<entries.length) details.append(button(t('showMore'),event=>{
        event.currentTarget.remove();
        more();
      }));
    }
    details.addEventListener('toggle',()=>{ if (details.open && !shown) more(); });
    box.append(details);
    return box;
  }
  function moreFindings() {
    const end = Math.min(rendered+25,model.findings.length);
    while (rendered < end) list.append(finding(model.findings[rendered++]));
    if (rendered<model.findings.length) list.append(button(t('showMore'),event=>{
      event.currentTarget.remove();
      moreFindings();
    }));
  }
  function message(style, symbol, title, body, action, target = list) {
    const box = node('div','message '+style);
    const mark = node('span','mark');
    mark.append(icon(symbol));
    box.append(mark,node('h3','',title),node('p','',body));
    if (action) box.append(action);
    target.append(box);
  }
  function pending() {
    clearTimeout(timer);
    if (compare) {
      compare.hidden = true;
      compare.removeAttribute('href');
    }
    model = problem = null;
    source.classList.remove('layered');
    $('mirror').replaceChildren();
    for (const id of ['report','quote','format']) $(id).disabled = true;
    $('status').textContent = t('checking');
    $('status').className = 'status';
    list.replaceChildren();
    $('count').hidden = true;
    $('summary').textContent = '';
  }
  function scan() {
    pending();
    if (!comparing && compare && !$('sample-label').hidden && compare.dataset.paired.split(' ').includes(compare.dataset.slug)) {
      compare.href = 'compare/?lang=' + (lang ? 'zh' : 'en') + '#' + compare.dataset.slug;
      compare.hidden = false;
    }
    const text = source.value;
    const empty = !text.length || (text.length <= limits.chars && /^[\t\n\r ]*$/.test(text));
    if (!empty) {
      try { model = analyze(text,{tokens:true}); }
      catch (e) { if (!(e instanceof IDLens.ScanError)) throw e; problem = e; }
    }
    paint(text,model);
    locate();
    $('size').textContent = bytes(new Blob([text]).size);
    $('status').className = 'status ' + (model ? 'ok' : empty ? '' : 'bad');
    $('status').textContent = t(model ? 'valid' : empty ? 'empty' : 'invalid');
    $('clear').disabled = $('copy-source').disabled = !text;
    $('format').disabled = $('report').disabled = !model;
    $('quote').disabled = !model?.stats.unsafe;
    if (empty) {
      message('blank','braces',t('noInput'),t('noInputBody'),button(t('tryIt'),()=>loadExample(0)));
    } else if (problem) {
      const {code,line,column,offset} = problem;
      message('','warning',t('problem'),t(code),button(t('location',line,column),()=>{
        jump({start:offset,end:offset+1,line,column});
      }));
    } else {
      const {stats,findings} = model;
      $('count').hidden = false;
      $('count').textContent = findings.length;
      $('summary').textContent = stats.integers === 1 ? t('one',stats.unsafe) : t('count',stats.integers,stats.unsafe);
      rendered = 0;
      if (findings.length) moreFindings();
      else message('success','check',t('clean'),t(stats.integers ? 'cleanBody' : 'zero'));
    }
  }
  function bytes(size) {
    return size < 1024 ? size+' B' : (size/1024).toFixed(1)+' KB';
  }

  // Only the source view is editable. Quoting and reports are derived copies.
  function reportText() {
    const text = ['ID Lens · ' + $('summary').textContent];
    for (const group of model.findings) {
      text.push('',t(group.kind)+' → '+group.value);
      if (group.stored && group.stored !== group.value) text.push(t('exact')+' = '+group.stored);
      for (const e of group.entries) text.push('  '+t('location',e.line,e.column)+'  '+e.path+' = '+e.raw+'  ('+t(e.change)+')');
    }
    return text.join('\n');
  }
  function preview() {
    const result = quoteUnsafe(source.value);
    const area = node('textarea');
    area.readOnly = true;
    area.spellcheck = false;
    area.value = result;
    area.setAttribute('aria-label',t('preview'));
    const actions = node('div','row');
    actions.append(button(t('copy'),()=>copy(result),'primary','copy'),
      button(t('download'),()=>{
        const url = URL.createObjectURL(new Blob([result],{type:'application/json'}));
        const link = node('a');
        link.download = 'id-lens-quoted.json';
        link.href = url;
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }));
    modal(t('preview'),node('p','',t('previewInfo',model.stats.unsafe)),area,actions);
  }
  function help() {
    const sections = [];
    for (const i of [1,2,3,5,6,4]) sections.push(node('h3','',t('help'+i)),node('p','',t('help'+i+'Body')));
    modal(t('help'),...sections);
  }
  async function readFile(file) {
    if (file.size > limits.chars*4) throw Error('INPUT_LIMIT');
    const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if (text.length > limits.chars) throw Error('INPUT_LIMIT');
    return text;
  }
  async function fileInput(file) {
    if (!file) return;
    const id = ++serial;
    try {
      const text = await readFile(file);
      if (id !== serial) return;
      load(text,file.name);
    } catch (e) { if (id === serial) toast(t(e.message === 'INPUT_LIMIT' ? 'INPUT_LIMIT' : 'fileError')); }
  }

  let feed, requests = [], search;
  function showRequests() {
    const rows = $('request-list');
    if (!rows) return;
    rows.replaceChildren();
    const q = search.value.trim().toLowerCase();
    for (const req of requests) {
      if (!(req.method+' '+req.status+' '+req.name).toLowerCase().includes(q)) continue;
      const b = button('',async()=>{
        const id = ++serial;
        b.disabled = true;
        const note = $('network-info');
        note.textContent = t('waiting');
        try {
          const text = await req.content(limits.chars);
          if (id !== serial || !dialog.open || !requests.includes(req)) return;
          dialog.close();
          if (comparing) diffView.receive(text,req.name);
          else load(text,req.name);
        } catch (e) {
          if (id === serial) note.textContent = t(e.message === 'INPUT_LIMIT' ? 'INPUT_LIMIT' : 'NO_BODY');
        } finally { b.disabled = false; }
      },'request');
      b.append(node('span','',req.method),node('span','',req.status),node('code','',req.name));
      b.title = req.time || req.name;
      rows.append(b);
    }
    if (!rows.childElementCount) rows.append(node('p','',t('noNetwork')));
  }
  function refreshRequests() {
    feed.refresh().catch(()=>{
      if ($('network-info')) $('network-info').textContent = t('NO_BODY');
    });
  }
  function network() {
    const row = node('div','row');
    search = node('input');
    search.id = 'filter';
    search.type = 'search';
    search.placeholder = t('filters');
    search.setAttribute('aria-label',t('filters'));
    search.addEventListener('input',showRequests);
    row.append(search,button(t('refresh'),refreshRequests),button(t('clearList'),()=>feed.clear()));
    const note = node('p','',t(comparing ? 'networkDiffHelp' : 'networkHelp'));
    note.id = 'network-info';
    note.setAttribute('role','status');
    const rows = node('div');
    rows.id = 'request-list';
    modal(t('network'),note,row,rows);
    showRequests();
    search.focus();
  }
  function hideMenu() {
    $('samples').setAttribute('aria-expanded','false');
    $('sample-menu').hidden = true;
  }
  const diffView = window.IDDiffUI({
    $, t, node, button, icon, label, digits, message, createEditor, bytes, readFile,
    modal, dialog, copy, toast, syncAddress,
    inspected: () => ({text:source.value, name:$('input-title').textContent, slug:inspectSlug})
  });
  function switchMode(next, initialCase) {
    if (!starting && comparing === next) return;
    comparing = next;
    hideMenu();
    $('mode-inspect').setAttribute('aria-pressed',String(!next));
    $('mode-diff').setAttribute('aria-pressed',String(next));
    $('inspect-actions').hidden = $('inspect-workspace').hidden = $('open').hidden = next;
    $('diff-actions').hidden = $('diff-workspace').hidden = !next;
    if (next && compare) compare.hidden = true;
    localize();
    if (next) diffView.show(initialCase);
    else if (!starting) scan();
    starting = false;
    syncAddress();
  }
  $('mode-inspect').onclick = ()=>switchMode(false);
  $('mode-diff').onclick = ()=>switchMode(true);
  $('samples').addEventListener('click',()=>{
    const open = $('sample-menu').hidden;
    $('sample-menu').hidden = !open;
    $('samples').setAttribute('aria-expanded',String(open));
  });
  document.addEventListener('click',event=>{
    if (!$('samples').contains(event.target)) hideMenu();
  });
  document.addEventListener('keydown',e=>{
    if (e.key === 'Escape' && !$('sample-menu').hidden) { hideMenu(); $('samples').focus(); }
  });
  $('help').onclick = help;
  $('close').onclick = ()=>dialog.close();
  dialog.addEventListener('close',()=>{
    serial++;
    if (!dialog.open) $('dialog-body').replaceChildren();
  });
  $('open').onclick = ()=>$('file').click();
  $('file').onchange = () => { fileInput($('file').files[0]); $('file').value = ''; };
  function hideDrops() {
    document.querySelectorAll('.drop').forEach(drop=>{ drop.hidden = true; });
  }
  document.addEventListener('dragover',e=>{
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      const active = comparing ? e.target.closest('[data-side]')?.querySelector('.drop') : $('drop');
      document.querySelectorAll('.drop').forEach(drop=>{ drop.hidden = dialog.open || active !== drop; });
    }
  });
  document.addEventListener('dragleave',e=>{ if (!e.relatedTarget) hideDrops(); });
  document.addEventListener('drop',e=>{
    hideDrops();
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    if (dialog.open) return;
    if (comparing) {
      const side = e.target.closest('[data-side]')?.dataset.side;
      if (side) diffView.file(side,e.dataTransfer.files[0]);
      else toast(t('selectSide'));
    } else fileInput(e.dataTransfer.files[0]);
  });
  $('format').onclick = ()=>{
    try { load(format(source.value),$('input-title').textContent,!$('sample-label').hidden); }
    catch (e) { toast(t(e.code)); }
  };
  $('clear').onclick = ()=>{load('',t('edited'));source.focus();};
  $('copy-source').onclick = ()=>copy(source.value);
  $('report').onclick = ()=>copy(reportText());
  $('quote').onclick = preview;
  $('theme').onclick = ()=>{dark = !dark;theme();};
  $('lang').onclick = ()=>{
    lang = 1-lang;
    explicitLang = true;
    localize();
    if (comparing) diffView.show();
    else scan();
    syncAddress();
  };
  source.oninput = ()=>{
    serial++;
    inspectSlug = '';
    syncAddress();
    $('sample-label').hidden = true;
    $('input-title').textContent = $('input-title').title = t('edited');
    pending();
    timer = setTimeout(scan,130);
  };
  document.querySelectorAll('[data-icon]').forEach(i=>i.append(icon(i.dataset.icon)));
  localize();
  theme();
  const api = globalThis.chrome?.devtools?.network;
  if (api) {
    $('network').hidden = false;
    $('network').onclick = network;
    feed = window.IDNetwork.createFeed(api,rows=>{
      requests = rows;
      $('requests').textContent = rows.length;
      if (dialog.open) showRequests();
    });
    refreshRequests();
  }
  const selectedCase = cases => cases.findIndex(item => '#'+item.slug === location.hash);
  loadExample(Math.max(0,selectedCase(examples)));
  switchMode(params.get('mode') === 'diff', Math.max(0,selectedCase(IDDiffCases)));
  if (demo) window.addEventListener('hashchange',()=>{
    const i = selectedCase(comparing ? IDDiffCases : examples);
    if (i < 0) return syncAddress();
    if (comparing) diffView.example(i);
    else loadExample(i);
  });
})();
