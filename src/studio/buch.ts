/**
 * Studio → Buchhaltung: Übersicht, Rechnungen, Ausgaben, Einstellungen.
 * Wird in src/pages/studio.astro eingebunden; API in worker/books-api.ts.
 */
type Any = Record<string, any>;
export type Ctx = {
  S: Any;
  app: HTMLElement;
  dlg: HTMLDialogElement;
  api: (path: string, opts?: RequestInit) => Promise<Any>;
  send: (path: string, method: string, body?: Any) => Promise<Any>;
  $: <T extends Element = HTMLElement>(s: string, r?: ParentNode) => T;
  $$: <T extends Element = HTMLElement>(s: string, r?: ParentNode) => T[];
  esc: (s: unknown) => string;
  toast: (t: string) => void;
  fail: (e: unknown) => void;
  sheet: (html: string, onSubmit?: (f: HTMLFormElement, btn: string) => unknown) => void;
  confirmBox: (title: string, text: string, ok: () => unknown) => void;
  chrome: () => void;
  openOffer: (id: string) => void;
};

export function createBuch(c: Ctx) {
  const { S, $, $$, esc, api, send, toast, fail, sheet } = c;
  const eur = (n: number) => (n / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const money = (n: number) => (n / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const toCents = (v: string) => Math.round(Number(String(v).replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100) || 0;
  const de = (t: number) => new Date(t).toLocaleDateString('de-DE');
  const isoDe = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const KIND: Any = { rechnung: 'Rechnung', abschlag: 'Anzahlung', storno: 'Storno' };
  const st = (i: Any): [string, string] =>
    i.status === 'entwurf' ? ['', 'Entwurf']
      : i.status === 'storniert' ? ['', 'storniert']
      : i.kind === 'storno' ? (i.status === 'offen' ? ['wait', 'Erstattung offen'] : i.status === 'bezahlt' ? ['done', 'erstattet'] : ['', 'Storno'])
      : i.status === 'bezahlt' ? ['done', 'bezahlt']
      : i.overdue ? ['wait', 'überfällig'] : ['', 'offen'];
  S.btab ??= 'uebersicht';
  S.byear ??= new Date().getFullYear();

  async function load() {
    try {
      S.data = await api('overview');
      S.b = await api('books');
      S.bsum = await api('books/summary?year=' + S.byear);
      if (!S.b.invoices.some((x: Any) => x.id === S.selInv)) S.selInv = S.b.invoices[0]?.id ?? null;
      if (S.selExp !== 'neu' && !S.b.expenses.some((x: Any) => x.id === S.selExp)) S.selExp = S.b.expenses[0]?.id ?? 'neu';
      render();
    } catch (e) { fail(e); }
  }

  /* ---------- Gerüst ---------- */
  function render() {
    c.chrome();
    const B = S.b;
    const tabsHtml = [['uebersicht', 'Übersicht'], ['rechnungen', 'Rechnungen'], ['ausgaben', 'Ausgaben'], ['einstellungen', 'Einstellungen']]
      .map(([k, l]) => `<button type="button" data-btab="${k}" aria-pressed="${S.btab === k}">${l}${k === 'einstellungen' && B.missing.length ? ' <span class="badge">!</span>' : ''}</button>`).join('');
    let side = '', main = '';
    if (S.btab === 'rechnungen') {
      side = B.invoices.length
        ? `<div class="list">${B.invoices.map((x: Any) => { const [cl, l] = st(x); return `<button class="item" data-inv="${x.id}" aria-current="${x.id === S.selInv}"><span class="t">${esc(x.number || 'Entwurf')} · ${esc(x.company || x.client || 'ohne Kunde')}</span><span class="chip ${cl}">${l}</span><span class="c">${KIND[x.kind] !== 'Rechnung' ? KIND[x.kind] + ' · ' : ''}${esc(x.title || '')} · ${eur(x.totals.gross)}</span></button>`; }).join('')}</div>`
        : '<div class="empty"><p class="note">Noch keine Rechnungen. Leg über „+ Neue Rechnung“ die erste an, gern direkt aus einem angenommenen Angebot.</p></div>';
      const inv = B.invoices.find((x: Any) => x.id === S.selInv);
      main = inv ? (inv.status === 'entwurf' ? invEditor(inv) : invView(inv)) : '';
    } else if (S.btab === 'ausgaben') {
      side = `<button class="item" data-exp="neu" aria-current="${S.selExp === 'neu'}"><span class="t">+ Neue Ausgabe</span><span class="c">Beleg fotografieren oder PDF hochladen</span></button>
        ${B.expenses.length ? `<div class="list">${B.expenses.map((x: Any) => `<button class="item" data-exp="${x.id}" aria-current="${x.id === S.selExp}"><span class="t">${esc(x.vendor)}</span><span class="chip">${eur(x.gross)}</span><span class="c">${isoDe(x.date)} · ${esc(x.category)}${x.file ? ' · Beleg' : ' · <b style="color:#c2390f">ohne Beleg</b>'}</span></button>`).join('')}</div>` : ''}`;
      main = expForm(B.expenses.find((x: Any) => x.id === S.selExp));
    } else if (S.btab === 'einstellungen') {
      side = '<p class="note">Diese Angaben stehen auf jeder Rechnung. Beim Festschreiben werden sie in die Rechnung kopiert, spätere Änderungen betreffen nur neue Rechnungen.</p>';
      main = settingsForm();
    } else {
      side = overviewSide();
      main = overviewMain();
    }
    c.app.innerHTML = `<div class="dash wrap" data-tab="${S.tab}">
      <aside class="side"><h1>Buchhaltung</h1><nav class="btabs">${tabsHtml}</nav>${side}</aside>
      <section class="main"><button class="btn ghost back" data-back>← Zurück</button>${main}</section></div>`;
    $$('[data-btab]').forEach((b) => (b.onclick = () => { S.btab = b.dataset.btab; S.tab = S.btab === 'uebersicht' || S.btab === 'einstellungen' ? 'proj' : 'list'; render(); }));
    $$('[data-back]').forEach((b) => (b.onclick = () => { S.tab = 'list'; render(); }));
    $$('[data-inv]').forEach((b) => (b.onclick = () => { S.selInv = b.dataset.inv; S.tab = 'proj'; render(); scrollTo(0, 0); }));
    $$('[data-exp]').forEach((b) => (b.onclick = () => { S.selExp = b.dataset.exp; S.tab = 'proj'; render(); scrollTo(0, 0); }));
    $$('[data-goto]').forEach((b) => (b.onclick = () => { S.btab = b.dataset.goto; S.tab = 'proj'; render(); }));
    $$('[data-openinv]').forEach((b) => (b.onclick = () => { S.btab = 'rechnungen'; S.selInv = b.dataset.openinv; S.tab = 'proj'; render(); scrollTo(0, 0); }));
    if (S.btab === 'rechnungen') { const inv = B.invoices.find((x: Any) => x.id === S.selInv); if (inv) (inv.status === 'entwurf' ? bindEditor : bindView)(inv); }
    if (S.btab === 'ausgaben') bindExp();
    if (S.btab === 'einstellungen') bindSettings();
    if (S.btab === 'uebersicht') bindOverview();
  }

  /* ---------- Übersicht ---------- */
  function overviewSide() {
    const y = new Date().getFullYear();
    const years = [y - 2, y - 1, y].filter((x) => x >= 2026 || x === y);
    return `<label>Jahr<select id="byear">${years.map((x) => `<option ${x === S.byear ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      ${S.b.missing.length ? `<div class="panel hot"><p><b>Für Rechnungen fehlt noch:</b> ${esc(S.b.missing.join(', '))}.</p><button class="btn acc" data-goto="einstellungen">Jetzt eintragen</button></div>` : ''}
      ${!S.b.mail ? '<p class="note">Der Mailversand ist noch nicht eingerichtet. Rechnungen kannst du trotzdem schreiben und das PDF selbst verschicken.</p>' : ''}`;
  }
  function overviewMain() {
    const s = S.bsum, set = S.b.settings, klein = set.vatMode === 'klein';
    const max = Math.max(1, ...s.months.map((m: Any) => Math.max(m.income, m.expenses)));
    const now = new Date();
    const curQ = s.year === now.getFullYear() ? Math.floor(now.getMonth() / 3) : 3;
    const cats = Object.entries(s.byCat as Record<string, number>).sort((a, b) => b[1] - a[1]);
    const catMax = Math.max(1, ...cats.map((x) => x[1]));
    return `<div class="head"><div><p class="mono soft">${s.year} · ${set.taxBasis === 'ist' ? 'nach Zahlungseingang (Ist)' : 'nach Rechnungsdatum (Soll)'}</p><h1>${s.profit >= 0 ? 'Gewinn' : 'Verlust'} ${eur(Math.abs(s.profit))}</h1></div></div>
      <div class="kpis">
        <div class="kpi"><span>Einnahmen</span><b>${eur(s.income)}</b><small>${klein ? 'bezahlt' : `netto ${eur(s.incomeNet)}`}</small></div>
        <div class="kpi"><span>Ausgaben</span><b>${eur(s.expenses)}</b><small>${klein ? 'mit Belegen' : `netto ${eur(s.expensesNet)}`}</small></div>
        <div class="kpi ${s.overdueCount ? 'hot' : ''}"><span>Offen</span><b>${eur(s.open)}</b><small>${s.openCount} Rechnung${s.openCount === 1 ? '' : 'en'}${s.overdueCount ? `, ${s.overdueCount} überfällig` : ''}</small></div>
      </div>
      <div class="panel"><div class="head"><h2>Monate</h2><span class="note"><i class="lg in"></i> Einnahmen <i class="lg out"></i> Ausgaben</span></div>
        <div class="bars">${s.months.map((m: Any) => `<div class="bm" title="${MONTHS[m.m - 1]}: Einnahmen ${eur(m.income)}, Ausgaben ${eur(m.expenses)}"><div class="bp"><i class="in" style="height:${(m.income / max) * 100}%"></i><i class="out" style="height:${(m.expenses / max) * 100}%"></i></div><small>${MONTHS[m.m - 1]}</small></div>`).join('')}</div></div>
      ${klein ? '<div class="panel"><h2>Umsatzsteuer</h2><p class="note">Du bist als Kleinunternehmer eingestellt (§ 19 UStG). Es fällt keine Umsatzsteuer an, Vorsteuer kannst du nicht abziehen.</p></div>'
        : `<div class="panel"><div class="head"><h2>Umsatzsteuer</h2><span class="note">für die Voranmeldung</span></div>
        <div class="scroll"><table class="ust"><thead><tr><th></th><th>USt eingenommen</th><th>Vorsteuer</th><th>Zahllast</th></tr></thead><tbody>
          ${s.quarters.map((q: Any, i: number) => `<tr class="${i === curQ ? 'cur' : ''}"><th>Q${q.q}</th><td>${eur(q.vatOut)}</td><td>${eur(q.vatIn)}</td><td><b>${q.due < 0 ? 'Erstattung ' + eur(-q.due) : eur(q.due)}</b></td></tr>`).join('')}
          <tr class="sum"><th>${s.year}</th><td>${eur(s.vatOut)}</td><td>${eur(s.vatIn)}</td><td><b>${eur(s.vatOut - s.vatIn)}</b></td></tr></tbody></table></div>
        <details><summary class="note">Nach Monaten</summary><div class="scroll"><table class="ust">${s.months.map((m: Any) => `<tr><th>${MONTHS[m.m - 1]}</th><td>${eur(m.vatOut)}</td><td>${eur(m.vatIn)}</td><td>${eur(m.vatOut - m.vatIn)}</td></tr>`).join('')}</table></div></details>
        <p class="note">Die Zahlen sind eine Hilfe für deine Voranmeldung bei ELSTER bzw. für deinen Steuerberater, keine Steuerberatung.</p></div>`}
      ${cats.length ? `<div class="panel"><h2>Ausgaben nach Kategorie</h2><div class="cats">${cats.map(([k, v]) => `<div class="cr"><span>${esc(k)}</span><span class="cb"><i style="width:${(v / catMax) * 100}%"></i></span><b>${eur(v)}</b></div>`).join('')}</div></div>` : ''}
      <div class="panel"><h2>Für den Steuerberater</h2><p class="note">Alle Rechnungen und Ausgaben des Jahres als Tabelle (CSV, öffnet in Excel oder Numbers). Die Belege lädst du in der Ausgabenliste einzeln herunter.</p>
        <div class="row"><a class="btn ghost" href="/api/studio/books/export?year=${s.year}&type=rechnungen" download>Rechnungen ${s.year} (CSV)</a><a class="btn ghost" href="/api/studio/books/export?year=${s.year}&type=ausgaben" download>Ausgaben ${s.year} (CSV)</a></div></div>`;
  }
  function bindOverview() {
    const y = $<HTMLSelectElement>('#byear');
    if (y) y.onchange = async () => { S.byear = Number(y.value); S.bsum = await api('books/summary?year=' + S.byear).catch((e) => { fail(e); return S.bsum; }); render(); };
  }

  /* ---------- Einstellungen ---------- */
  function settingsForm() {
    const s = S.b.settings;
    const f = (k: string, l: string, extra = '') => `<label>${l}<input name="${k}" value="${esc(s[k])}" ${extra}></label>`;
    return `<div class="head"><h1>Einstellungen</h1><span class="saved" id="bsaved"></span></div>
      ${S.b.missing.length ? `<p class="panel hot">Ohne diese Angaben lässt das Studio keine Rechnung raus: <b>${esc(S.b.missing.join(', '))}</b></p>` : ''}
      <form class="panel" id="bset" autocomplete="off">
        <h2>Absender</h2>
        <div class="form">${f('company', 'Firmenname (optional, z. B. nach der Gründung)')}${f('owner', 'Inhaber/in')}${f('street', 'Straße und Nr.')}<div class="form" style="grid-template-columns:110px minmax(0,1fr)">${f('zip', 'PLZ', 'inputmode="numeric"')}${f('city', 'Ort')}</div>${f('email', 'E-Mail', 'type="email"')}${f('web', 'Website')}</div>
        <h2>Steuer</h2>
        <div class="form">${f('taxNo', 'Steuernummer (vom Finanzamt)')}${f('vatId', 'USt-IdNr. (falls vorhanden)')}
          <label>Umsatzsteuer<select name="vatMode"><option value="regel" ${s.vatMode === 'regel' ? 'selected' : ''}>Regelbesteuert (19 % auf Rechnungen)</option><option value="klein" ${s.vatMode === 'klein' ? 'selected' : ''}>Kleinunternehmer (§ 19 UStG, ohne USt)</option></select></label>
          <label>Umsatzsteuer abrechnen nach<select name="taxBasis"><option value="ist" ${s.taxBasis === 'ist' ? 'selected' : ''}>Zahlungseingang (Ist-Versteuerung)</option><option value="soll" ${s.taxBasis === 'soll' ? 'selected' : ''}>Rechnungsdatum (Soll-Versteuerung)</option></select></label></div>
        <p class="note">Die Ist-Versteuerung musst du beim Finanzamt beantragen (meist bei der Anmeldung angekreuzt). Wenn du unsicher bist, frag deinen Steuerberater.</p>
        <h2>Bankverbindung</h2>
        <div class="form">${f('iban', 'IBAN', 'autocomplete="off" spellcheck="false"')}${f('bic', 'BIC (optional)')}${f('bank', 'Bank (optional)')}<label>Zahlungsziel in Tagen<input name="payDays" inputmode="numeric" value="${esc(s.payDays)}"></label></div>
        <label>Zusatz in der Fußzeile (optional, z. B. Handelsregister nach der Gründung)<textarea name="footer" rows="2" maxlength="600">${esc(s.footer)}</textarea></label>
        <div class="row"><button class="btn acc">Speichern</button></div>
      </form>`;
  }
  function bindSettings() {
    const f = $<HTMLFormElement>('#bset');
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await send('books/settings', 'PATCH', Object.fromEntries(new FormData(f)));
        S.b.settings = r.settings; S.b.missing = r.missing;
        toast('Gespeichert'); render();
      } catch (x) { fail(x); }
    };
  }

  /* ---------- Rechnungen ---------- */
  function sumsHtml(i: Any) {
    const t = i.totals, klein = S.b.settings.vatMode === 'klein';
    return `${t.discount ? `<div class="r"><span>Zwischensumme</span><span>${eur(t.sum)}</span></div><div class="r"><span>Rabatt ${String(i.discount).replace('.', ',')} %</span><span>– ${eur(t.discount)}</span></div>` : ''}
      ${klein ? '' : `<div class="r"><span>Netto</span><span>${eur(t.net)}</span></div><div class="r"><span>${t.rate} % USt</span><span>${eur(t.vat)}</span></div>`}
      <div class="r big"><span>Rechnungsbetrag</span><span>${eur(t.gross)}</span></div>`;
  }
  function invEditor(i: Any) {
    const units: string[] = S.b.units, klein = S.b.settings.vatMode === 'klein';
    return `<div class="head"><div><p class="mono soft">${KIND[i.kind]}-Entwurf · Nummer kommt beim Festschreiben</p><h1>${esc(i.title || 'Neue Rechnung')}</h1></div><span class="saved" id="isaved">gespeichert</span></div>
      ${S.b.missing.length ? `<p class="panel hot">Bevor du festschreiben kannst, fehlt in den Einstellungen: <b>${esc(S.b.missing.join(', '))}</b>. <button class="btn ghost" type="button" data-goto="einstellungen">Eintragen</button></p>` : ''}
      <form class="panel" id="invForm" autocomplete="off">
        <h2>Kunde</h2>
        <div class="form"><label>Name<input name="client" maxlength="200" value="${esc(i.client)}"></label><label>Firma (optional)<input name="company" maxlength="200" value="${esc(i.company)}"></label>
        <label>E-Mail<input name="email" type="email" maxlength="200" value="${esc(i.email)}"></label><label>Anschrift (Pflicht)<textarea name="address" rows="2" maxlength="600" placeholder="Straße und Nr.\nPLZ Ort">${esc(i.address)}</textarea></label></div>
        <h2>Rechnung</h2>
        <div class="form"><label class="full">Titel<input name="title" maxlength="200" value="${esc(i.title)}"></label>
        <label>Leistungsdatum bzw. von<input name="service_from" type="date" value="${esc(i.service_from)}"></label><label>bis (optional, bei Zeiträumen)<input name="service_to" type="date" value="${esc(i.service_to)}"></label></div>
        <label>Einleitung (optional)<textarea name="intro" rows="2" maxlength="3000">${esc(i.intro)}</textarea></label>
        <div class="head"><h2>Positionen</h2><button type="button" class="btn ghost" id="iAdd">+ Position</button></div>
        <div class="poshead"><span>Leistung</span><span>Menge</span><span>Einheit</span><span>Einzelpreis (${klein ? 'Endpreis' : 'netto'})</span><span></span></div>
        <div id="ipos">${i.items.map((it: Any, k: number) => `<div class="pos" data-i="${k}">
          <div class="tt"><input data-f="title" value="${esc(it.title)}" placeholder="Leistung" aria-label="Leistung"><textarea data-f="desc" rows="1" placeholder="Beschreibung (optional)" aria-label="Beschreibung">${esc(it.desc)}</textarea></div>
          <input data-f="qty" inputmode="decimal" value="${String(it.qty).replace('.', ',')}" aria-label="Menge">
          <select data-f="unit" aria-label="Einheit">${units.map((u) => `<option ${u === it.unit ? 'selected' : ''}>${u}</option>`).join('')}</select>
          <div class="pr"><input data-f="price" inputmode="decimal" value="${money(it.price)}" aria-label="Einzelpreis"></div>
          <button type="button" class="ib" data-irm="${k}" aria-label="Position entfernen">×</button>
          <span class="tot">${eur(Math.round(it.qty * it.price))}</span></div>`).join('') || '<p class="note">Noch keine Positionen.</p>'}</div>
        <div class="form"><label>Rabatt in %<input name="discount" inputmode="decimal" value="${String(i.discount || 0).replace('.', ',')}"></label><label>Zahlungsziel (Tage)<input name="due_days" inputmode="numeric" value="${esc(i.due_days)}"></label>
        ${klein ? '' : `<label>USt-Satz<select name="vat_rate">${[19, 7, 0].map((r) => `<option value="${r}" ${Number(i.vat_rate) === r ? 'selected' : ''}>${r} %</option>`).join('')}</select></label><label>Hinweis bei 0 % (z. B. Reverse Charge)<input name="vat_note" maxlength="300" value="${esc(i.vat_note)}"></label>`}</div>
        <label>Hinweis auf der Rechnung (optional)<textarea name="note" rows="2" maxlength="3000">${esc(i.note)}</textarea></label>
        <div class="sums" id="isums">${sumsHtml(i)}</div>
      </form>
      <div class="panel"><div class="row">${i.email ? `<button class="btn acc" id="iIssueMail">Festschreiben und an ${esc(i.email)} senden</button>` : ''}<button class="btn ${i.email ? 'ghost' : 'acc'}" id="iIssue">Nur festschreiben</button><a class="btn ghost" href="/api/studio/invoices/${i.id}/pdf" target="_blank">PDF-Vorschau</a><button class="btn danger" id="iDel">Entwurf löschen</button></div>
      <p class="note">Nach dem Festschreiben bekommt die Rechnung ihre Nummer und kann nicht mehr geändert werden. Korrekturen gehen dann nur über eine Stornorechnung.</p></div>`;
  }
  let saveT: number | undefined;
  function readItems() {
    return $$('#ipos .pos').map((r) => {
      const g = (f: string) => ($(`[data-f="${f}"]`, r) as HTMLInputElement).value;
      return { title: g('title'), desc: g('desc'), qty: Number(g('qty').replace(',', '.')) || 0, unit: g('unit'), price: toCents(g('price')) };
    });
  }
  function bindEditor(i: Any) {
    const form = $<HTMLFormElement>('#invForm');
    const save = async (items?: Any[]) => {
      clearTimeout(saveT);
      const fd: Any = Object.fromEntries(new FormData(form));
      fd.items = items ?? readItems();
      $('#isaved').textContent = 'speichert …';
      try {
        const r = await send('invoices/' + i.id, 'PATCH', fd);
        const k = S.b.invoices.findIndex((x: Any) => x.id === i.id);
        S.b.invoices[k] = r;
        $('#isaved').textContent = 'gespeichert';
        $('#isums').innerHTML = sumsHtml(r);
        $$('#ipos .pos').forEach((row, n) => { const it = r.items[n]; if (it) $('.tot', row).textContent = eur(Math.round(it.qty * it.price)); });
        const li = $('.item[aria-current="true"] .c'); if (li) li.textContent = `${r.title || ''} · ${eur(r.totals.gross)}`;
        return r;
      } catch (e) { $('#isaved').textContent = 'nicht gespeichert'; fail(e); }
    };
    form.oninput = () => { $('#isaved').textContent = '…'; clearTimeout(saveT); saveT = window.setTimeout(() => save(), 700); };
    form.onchange = () => save();
    const rebuild = async (items: Any[]) => { await save(items); render(); };
    $('#iAdd').onclick = () => rebuild([...readItems(), { title: '', desc: '', qty: 1, unit: 'pauschal', price: 0 }]);
    $$('[data-irm]').forEach((b) => (b.onclick = () => { const it = readItems(); it.splice(Number(b.dataset.irm), 1); rebuild(it); }));
    $('#iDel').onclick = () => c.confirmBox('Entwurf löschen?', 'Der Rechnungsentwurf wird gelöscht.', async () => { await send('invoices/' + i.id, 'DELETE'); S.selInv = null; S.tab = 'list'; await load(); });
    const issue = async (email: boolean) => {
      await save();
      try {
        const r = await send(`invoices/${i.id}/issue`, 'POST', { email });
        toast(email ? (r.emailed ? `${r.invoice.number} ist raus` : `${r.invoice.number} festgeschrieben. Mail ging nicht raus: ${r.mailError}`) : `${r.invoice.number} festgeschrieben`);
        await load();
      } catch (e) { fail(e); }
    };
    $('#iIssue').onclick = () => issue(false);
    const im = $('#iIssueMail'); if (im) im.onclick = () => issue(true);
  }
  function invView(i: Any) {
    const [cl, l] = st(i);
    const ref = i.ref ? S.b.invoices.find((x: Any) => x.id === i.ref) : null;
    const stornoOf = S.b.invoices.find((x: Any) => x.ref === i.id);
    const offer = i.offer ? S.b.offers.find((o: Any) => o.id === i.offer) : null;
    return `<div class="head"><div><p class="mono soft">${KIND[i.kind]} · ${de(i.issued)}${i.emailed ? ' · per Mail verschickt' : ''}${i.reminded ? ' · erinnert ' + de(i.reminded) : ''}</p><h1>${esc(i.number)}</h1></div><span class="chip ${cl}">${l}</span></div>
      ${i.status === 'offen' && i.kind !== 'storno' ? `<div class="panel ${i.overdue ? 'hot' : ''}"><p><b>${i.overdue ? 'Überfällig seit' : 'Fällig am'} ${de(i.due)}.</b> ${eur(i.totals.gross)} offen.</p><div class="row"><button class="btn acc" id="iPaid">Als bezahlt markieren</button>${S.b.mail && i.email ? `<button class="btn ghost" id="iRemind">Zahlungserinnerung senden</button>` : ''}</div></div>` : ''}
      ${i.kind === 'storno' && i.status === 'offen' ? `<div class="panel hot"><p><b>Die stornierte Rechnung war schon bezahlt.</b> Überweise ${eur(-i.totals.gross)} zurück und markiere es dann hier.</p><button class="btn acc" id="iPaid">Als erstattet markieren</button></div>` : ''}
      ${i.paid ? `<p class="panel" style="border-color:var(--ok)"><b>${i.kind === 'storno' ? 'Erstattet' : 'Bezahlt'} am ${de(i.paid)}.</b> <button class="btn ghost" id="iUnpaid" style="margin-left:8px">Zurücknehmen</button></p>` : ''}
      ${stornoOf ? `<p class="panel">Storniert durch <button class="btn ghost" data-openinv="${stornoOf.id}">${esc(stornoOf.number)}</button></p>` : ''}
      ${ref ? `<p class="panel">Storniert die Rechnung <button class="btn ghost" data-openinv="${ref.id}">${esc(ref.number)}</button></p>` : ''}
      <div class="panel"><dl class="kv"><dt>Kunde</dt><dd>${esc([i.company, i.client].filter(Boolean).join(', '))}<br><span class="soft" style="white-space:pre-line">${esc(i.address)}</span></dd>
        <dt>E-Mail</dt><dd>${esc(i.email || '–')}</dd><dt>Leistung</dt><dd>${isoDe(i.service_from)}${i.service_to && i.service_to !== i.service_from ? ' – ' + isoDe(i.service_to) : ''}</dd>
        ${offer ? `<dt>Angebot</dt><dd><button class="btn ghost" data-openoff="${offer.id}">${esc(offer.number)}</button></dd>` : ''}</dl>
        <table class="prevt">${i.items.map((it: Any) => `<tr><td>${esc(it.title)}${it.desc ? `<div class="soft">${esc(it.desc)}</div>` : ''}</td><td>${String(it.qty).replace('.', ',')} ${esc(it.unit)}</td><td>${eur(Math.round(it.qty * it.price))}</td></tr>`).join('')}</table>
        <div class="sums">${sumsHtml(i)}</div>
        <div class="row"><a class="btn" href="/api/studio/invoices/${i.id}/pdf" target="_blank">PDF</a><a class="btn ghost" href="/api/studio/invoices/${i.id}/pdf" download="${esc(i.number)}.pdf">Herunterladen</a>${S.b.mail && i.email ? `<button class="btn ghost" id="iMail">${i.emailed ? 'Erneut per Mail senden' : 'Per Mail senden'}</button>` : ''}</div></div>
      <div class="panel"><h2>Weiter</h2><div class="row">
        ${i.kind !== 'storno' ? '<button class="btn ghost" id="iNext">Folgerechnung (Kopie)</button>' : ''}
        ${i.kind !== 'storno' && i.status !== 'storniert' ? '<button class="btn danger" id="iStorno">Stornieren</button>' : ''}<button class="btn ghost" id="iKill">Endgültig löschen</button></div>
        <p class="note">Folgerechnung: kopiert alles als neuen Entwurf, bei Monatsrechnungen gleich mit dem nächsten Monat. Stornieren erstellt eine Stornorechnung mit eigener Nummer; die Rechnung bleibt zur Dokumentation erhalten.</p></div>`;
  }
  function bindView(i: Any) {
    const paid = $('#iPaid');
    if (paid) paid.onclick = () => sheet(`<h2>${i.kind === 'storno' ? 'Erstattet' : 'Bezahlt'} am</h2><label>Datum des Zahlungseingangs<input type="date" name="d" value="${today()}" required></label><div class="row"><button class="btn acc" value="ok">Speichern</button><button class="btn ghost" value="x" formnovalidate>Abbrechen</button></div>`, async (f) => {
      await send('invoices/' + i.id, 'PATCH', { paid: (f.elements.namedItem('d') as HTMLInputElement).value });
      await load();
    });
    const up = $('#iUnpaid'); if (up) up.onclick = async () => { await send('invoices/' + i.id, 'PATCH', { paid: null }).catch(fail); load(); };
    const rm = $('#iRemind'); if (rm) rm.onclick = async () => { try { await send(`invoices/${i.id}/remind`, 'POST'); toast('Erinnerung ist raus'); load(); } catch (e) { fail(e); } };
    const ml = $('#iMail'); if (ml) ml.onclick = async () => { try { await send(`invoices/${i.id}/mail`, 'POST'); toast('Rechnung ist raus'); load(); } catch (e) { fail(e); } };
    const nx = $('#iNext'); if (nx) nx.onclick = async () => { const r = await send('invoices', 'POST', { from: i.id }).catch(fail); if (r) { S.selInv = r.id; await load(); toast('Entwurf angelegt'); } };
    const sto = $('#iStorno');
    if (sto) sto.onclick = () => sheet(`<h2>Rechnung ${esc(i.number)} stornieren?</h2><p class="note">Es wird eine Stornorechnung mit eigener Nummer und negativem Betrag erstellt. Beides bleibt gespeichert. Danach kannst du eine korrigierte Rechnung schreiben.</p><div class="row"><button class="btn danger" value="ok">Stornieren</button><button class="btn ghost" value="x" formnovalidate>Abbrechen</button></div>`, async () => {
      const r = await send(`invoices/${i.id}/storno`, 'POST');
      S.selInv = r.id; await load(); toast(`Storno ${r.number} erstellt`);
    });
    const kill = $('#iKill');
    if (kill) kill.onclick = () => sheet(`<h2>Rechnung ${esc(i.number)} endgültig löschen?</h2>
      <p class="note">Gedacht für Test- oder Fehlrechnungen, die nie beim Kunden waren. Eine verschickte Rechnung musst du aufbewahren und mit <b>Stornieren</b> korrigieren, sonst gibt es Ärger mit dem Finanzamt. Das Löschen lässt sich nicht rückgängig machen.${i.kind === 'storno' ? ' Die stornierte Rechnung wird wieder offen.' : ''}</p>
      <label>Zum Bestätigen die Nummer eintippen: <b>${esc(i.number)}</b><input name="n" autocomplete="off" autocapitalize="characters" required></label>
      <p class="error" hidden></p>
      <div class="row"><button class="btn danger" value="ok">Endgültig löschen</button><button class="btn ghost" value="x" formnovalidate>Abbrechen</button></div>`, async (f) => {
      const n = (f.elements.namedItem('n') as HTMLInputElement).value.trim().toUpperCase();
      if (n !== i.number) throw new Error('Die Nummer stimmt nicht.');
      await send(`invoices/${i.id}?confirm=${encodeURIComponent(n)}`, 'DELETE');
      S.selInv = null; S.tab = 'list'; await load(); toast(`${i.number} gelöscht`);
    });
    $$('[data-openoff]', c.app).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); c.openOffer(b.dataset.openoff!); }));
  }

  /** Neue Rechnung: frei oder aus einem Angebot */
  function newInvoice(offerId?: string, project?: Any) {
    const offers: Any[] = (S.b?.offers ?? []).filter((o: Any) => !project || o.project === project.id || o.id === offerId);
    const pick = offerId ? offers.find((o) => o.id === offerId) : null;
    sheet(`<h2>Neue Rechnung</h2>
      ${project ? `<p class="note">Für das Projekt <b>${esc(project.title)}</b> (${esc(project.client)})</p>` : ''}
      <label>Grundlage<select name="offer"><option value="">${project ? 'Ohne Angebot, mit Kundendaten aus dem Projekt' : 'Leer anfangen'}</option>${offers.filter((o) => o.status === 'angenommen').map((o) => `<option value="${o.id}" ${o.id === pick?.id ? 'selected' : ''}>${esc(o.number)} · ${esc(o.client)} · ${esc(o.title)}</option>`).join('')}</select></label>
      <fieldset class="modesel" id="msel"><legend class="note">Was berechnest du?</legend>
        <label class="check"><input type="radio" name="mode" value="voll" checked> <span>Einmalige Leistungen aus dem Angebot <span class="soft">(bereits gestellte Anzahlungen werden abgezogen)</span></span></label>
        <label class="check"><input type="radio" name="mode" value="abschlag"> <span>Anzahlung <input name="pct" inputmode="numeric" value="50" style="width:70px;display:inline-block"> %</span></label>
        <label class="check"><input type="radio" name="mode" value="monat"> <span>Monatliche Leistungen für diesen Monat</span></label></fieldset>
      <p class="error" hidden></p>
      <div class="row"><button class="btn acc" value="ok">Entwurf anlegen</button><button class="btn ghost" value="x" formnovalidate>Abbrechen</button></div>`, async (f) => {
      const fd = Object.fromEntries(new FormData(f)) as Any;
      const r = await send('invoices', 'POST', fd.offer ? { offer: fd.offer, mode: fd.mode, pct: fd.pct } : project ? { project: project.id } : {});
      S.mode = 'buch'; S.btab = 'rechnungen'; S.selInv = r.id; S.tab = 'proj';
      await load();
    });
    const sel = $<HTMLSelectElement>('select[name=offer]', c.dlg);
    const ms = $('#msel', c.dlg);
    const upd = () => { ms.hidden = !sel.value; const o = offers.find((x) => x.id === sel.value); const mo = $<HTMLInputElement>('input[value=monat]', ms).closest('label') as HTMLElement; mo.hidden = !o?.monthly; };
    sel.onchange = upd; upd();
  }
  async function fromOffer(offerId: string) {
    if (!S.b) S.b = await api('books').catch(() => null);
    if (S.b) newInvoice(offerId);
  }
  /** Rechnung aus einem Projekt: das angenommene Angebot des Projekts ist vorausgewählt. */
  async function fromProject(p: Any) {
    S.b = await api('books').catch(() => S.b);
    if (!S.b) return;
    const o = (S.b.offers ?? []).find((x: Any) => x.project === p.id && x.status === 'angenommen');
    newInvoice(o?.id, p);
  }

  /* ---------- Ausgaben ---------- */
  function expForm(e?: Any) {
    const cats: string[] = S.b.categories, klein = S.b.settings.vatMode === 'klein';
    const x = e ?? { date: today(), vendor: '', category: 'Sonstiges', note: '', gross: 0, vat_rate: klein ? 0 : 19 };
    return `<div class="head"><div><p class="mono soft">${e ? 'Ausgabe' : 'Neue Ausgabe'}</p><h1>${e ? esc(e.vendor) : 'Beleg erfassen'}</h1></div></div>
      <form class="panel" id="expForm">
        <label class="upl">${e?.file ? `Beleg: <a href="/api/studio/files/${e.file}" target="_blank">${esc(e.file_name || 'ansehen')}</a> · ersetzen:` : 'Beleg (Foto oder PDF)'}<input type="file" name="file" accept="image/*,application/pdf" capture="environment"></label>
        <div class="form"><label>Datum<input type="date" name="date" value="${esc(x.date)}" required></label><label>Wo gekauft / von wem<input name="vendor" maxlength="160" value="${esc(x.vendor)}" required placeholder="z. B. Adobe, Saturn, Druckerei"></label>
        <label>Betrag brutto (€)<input name="gross" inputmode="decimal" value="${x.gross ? money(x.gross) : ''}" required placeholder="0,00"></label>
        <label>Darin enthaltene USt<select name="vat_rate">${[19, 7, 0].map((r) => `<option value="${r}" ${Number(x.vat_rate) === r ? 'selected' : ''}>${r} %</option>`).join('')}</select></label>
        <label>Kategorie<select name="category">${cats.map((k) => `<option ${k === x.category ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
        <label>Notiz (optional)<input name="note" maxlength="600" value="${esc(x.note)}" placeholder="z. B. für Projekt Café Nord"></label></div>
        ${e ? `<p class="note">${klein ? '' : `Vorsteuer ${eur(e.vat)} · netto ${eur(e.gross - e.vat)}`}</p>` : ''}
        <p class="error" hidden></p>
        <div class="row"><button class="btn acc">${e ? 'Speichern' : 'Ausgabe speichern'}</button>${e ? '<button type="button" class="btn danger" id="expDel">Löschen</button>' : ''}</div>
        <p class="note">Bewahre Belege 8 Jahre auf. Hier sind sie gespeichert, ein Export für den Steuerberater ist in der Übersicht.</p>
      </form>`;
  }
  function bindExp() {
    const f = $<HTMLFormElement>('#expForm');
    const e = S.b.expenses.find((x: Any) => x.id === S.selExp);
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const er = $('.error', f); er.hidden = true;
      const btn = $<HTMLButtonElement>('button.acc', f); btn.disabled = true; btn.textContent = 'Speichert …';
      try {
        const fd = new FormData(f);
        const file = fd.get('file') as File | null;
        if (file && file.size && file.type.startsWith('image/') && file.size > 1_500_000) fd.set('file', await shrink(file), file.name.replace(/\.\w+$/, '') + '.jpg');
        const r = await c.api(e ? 'expenses/' + e.id : 'expenses', { method: 'POST', body: fd });
        S.selExp = e ? e.id : 'neu';
        toast(e ? 'Gespeichert' : `${r.vendor}: ${eur(r.gross)} erfasst`);
        await load();
      } catch (x) { er.textContent = (x as Error).message; er.hidden = false; btn.disabled = false; btn.textContent = 'Speichern'; }
    };
    const d = $('#expDel');
    if (d && e) d.onclick = () => c.confirmBox('Ausgabe löschen?', 'Die Ausgabe und ihr Beleg werden gelöscht.', async () => { await send('expenses/' + e.id, 'DELETE'); S.selExp = 'neu'; await load(); });
  }
  /** Handyfotos von Belegen verkleinern (lesbar bleiben, Speicher sparen) */
  async function shrink(file: File): Promise<Blob> {
    try {
      const img = await createImageBitmap(file);
      const k = Math.min(1, 2200 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise((res) => cv.toBlob((b) => res(b || file), 'image/jpeg', 0.85));
    } catch { return file; }
  }

  return {
    load, render, fromOffer, fromProject,
    newClick: () => (S.btab === 'ausgaben' ? (S.selExp = 'neu', S.tab = 'proj', render()) : newInvoice()),
    newLabel: () => (S.btab === 'ausgaben' ? '+ Neue Ausgabe' : '+ Neue Rechnung'),
  };
}
