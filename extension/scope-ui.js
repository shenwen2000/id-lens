/* One visible input, with an independent selection for each workspace. */
'use strict';
globalThis.IDScopeUI = function ({ $, t, node, button, label, modal, change }) {
  const input = $('scope'), choices = $('scope-presets');
  const state = new Map();
  let selected;
  function update() {
    input.placeholder = t('scopePlaceholder');
    input.value = selected.value;
    $('scope-clear').hidden = !selected.value;
    choices.replaceChildren();
    choices.hidden = !selected.choices.length && !selected.value;
    for (const path of ['', ...selected.choices]) {
      const b = button('',() => {
        apply(path);
        const active = choices.querySelector('[aria-pressed="true"]');
        (active || input).focus({ preventScroll:true });
      });
      const text = path || t('allFields');
      const caption = node(path ? 'code' : 'span','',text);
      caption.dir = 'ltr';
      b.append(caption);
      label(b,text);
      b.setAttribute('aria-pressed',String(path === selected.value));
      choices.append(b);
    }
  }
  function mode(id) {
    if (!state.has(id)) state.set(id,{ value:'', choices:[] });
    selected = state.get(id);
    input.removeAttribute('aria-invalid');
    update();
  }
  function set(value = '') {
    selected.value = value;
    selected.choices = [];
    input.removeAttribute('aria-invalid');
    update();
  }
  function apply(value, typing = false) {
    selected.value = value;
    input.removeAttribute('aria-invalid');
    update();
    change(typing);
  }
  // A suggestion can come from a numeric finding or a diff, never a string
  // value. Array positions generalize to [*], even for nested arrays.
  function suggest(paths) {
    if (selected.value) return;
    const offered = new Set();
    for (const path of paths) {
      if (path.length > 180) continue;
      offered.add(IDLens.scopeForPath(path));
      if (offered.size === 4) break;
    }
    const next = Array.from(offered);
    if (next.length === selected.choices.length && next.every((p,i) => p === selected.choices[i])) return;
    selected.choices = next;
    update();
  }
  function problem(code, offset = 0) {
    input.setAttribute('aria-invalid','true');
    const invalid = code === 'INVALID_SCOPE';
    const action = button(t(invalid ? 'editScope' : 'resetScope'),() => {
      if (invalid) {
        input.focus();
        input.setSelectionRange(offset,offset+1);
      } else {
        apply('');
        input.focus();
      }
    });
    return [t(invalid ? 'invalidScope' : 'noScopeMatch'),t(code),action];
  }
  input.addEventListener('input',() => apply(input.value,true));
  input.addEventListener('keydown',e => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && input.value) { e.preventDefault(); apply(''); }
    if (e.key === 'Enter') { e.preventDefault(); change(false); }
  });
  $('scope-clear').onclick = () => { apply(''); input.focus(); };
  $('scope-help').onclick = () => {
    const tips = [node('p','',t('scopeIntro'))];
    for (const [path,key] of [['$.id','scopeSimple'],['$.orders[*].id','scopeArray'],
      ['$[0].id','scopeIndex'],['$["user.id"]','scopeQuoted']]) {
      const row = node('div','scope-example');
      row.append(node('code','',path),node('span','',t(key)));
      tips.push(row);
    }
    modal(t('scopeHelp'),...tips,node('p','',t('scopeFooter')));
  };
  mode('inspect');
  return {
    mode, set, update, suggest, problem,
    forget() { selected.choices = []; update(); },
    valid() { input.removeAttribute('aria-invalid'); },
    get value() { return selected.value || undefined; }
  };
};
