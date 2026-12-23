/* Módulo "Gelo e Suco de Laranja"
 * - Lançamentos de suco de laranja (galão FIXO de 5 litros) e de gelo (pacote FIXO de 20 kg).
 * - Visão geral com consumo e valores por mês e por ano; aba de Configurações com o valor do galão e do pacote.
 * - Cada lançamento guarda o valor unitário da época: mudar o valor nas Configurações vale só para os próximos lançamentos.
 * - Dados no Supabase (tabelas gs_lancamentos e gs_config — veja gelosuco.sql), compartilhados no mesmo workspace do site.
 * - Carregado ANTES do script.js; usa as globais dele (db, state, toast, chartTheme) só em tempo de uso.
 */
(function () {
  'use strict';

  var GALAO_L = 5;     /* suco de laranja: galão fixo de 5 litros */
  var PACOTE_KG = 20;  /* gelo: pacote (saco) fixo de 20 kg */
  var MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  var MES3 = MES.map(function (m) { return m.slice(0, 3); });
  var COR = {SUCO: '#f26a1b', GELO: '#5fb8e6'};
  var S = {rows: [], cfg: {galao: 0, pacote: 0}, error: null, missing: false, ready: false, year: new Date().getFullYear(), charts: {}, editing: null};

  function el(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
  function money(v) { return Number(v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'}); }
  function num(v, d) { return Number(v || 0).toLocaleString('pt-BR', {maximumFractionDigits: d == null ? 2 : d}); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoToday() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dfmt(iso) { return iso && iso.length >= 10 ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—'; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function zeros() { var a = []; for (var i = 0; i < 12; i++) a.push(0); return a; }
  function note(msg) { if (typeof toast === 'function') toast(msg); }
  function fmtMil(v) { return v >= 1000 ? (v / 1000).toLocaleString('pt-BR') + ' mil' : v; }

  function nameOf(p) { return p === 'SUCO' ? 'Suco de laranja' : 'Gelo'; }
  function unitOf(p) { return p === 'SUCO' ? GALAO_L : PACOTE_KG; }
  function useUnit(p) { return p === 'SUCO' ? 'L' : 'kg'; }
  function qtyText(p, q) {
    var one = Math.abs(q - 1) < 1e-9;
    return num(q, 2) + ' ' + (p === 'SUCO' ? (one ? 'galão' : 'galões') : (one ? 'pacote' : 'pacotes'));
  }
  function useText(p, q) { return num(q * unitOf(p), 2) + ' ' + useUnit(p); }
  function norm(r) {
    return {id: r.id, date: String(r.data || '').slice(0, 10), prod: r.produto, qty: Number(r.quantidade) || 0,
      unit: Number(r.valor_unitario) || 0, total: Number(r.valor_total) || 0, note: r.observacao || ''};
  }
  function cfgPrice(p) { return p === 'SUCO' ? S.cfg.galao : S.cfg.pacote; }

  /* ---------- Carregar / limpar ---------- */
  async function load() {
    try {
      var a = await db.from('gs_lancamentos').select('*').order('data', {ascending: false});
      if (a.error) throw a.error;
      var b = await db.from('gs_config').select('*').maybeSingle();
      if (b.error) throw b.error;
      S.rows = (a.data || []).map(norm);
      S.cfg = {galao: b.data ? Number(b.data.valor_galao) || 0 : 0, pacote: b.data ? Number(b.data.valor_pacote) || 0 : 0};
      S.error = null; S.missing = false;
    } catch (e) {
      S.rows = []; S.cfg = {galao: 0, pacote: 0}; S.error = e || {message: 'erro desconhecido'};
      S.missing = /42P01|PGRST205|does not exist|schema cache|Could not find the table/i.test(String((e && e.message) || '') + ' ' + String((e && e.code) || ''));
    }
    S.ready = true;
    var p = window.Modulos && window.Modulos.page && window.Modulos.page();
    if (p && p.indexOf('gs-') === 0) render(p); else showNotice();
  }
  function reset() { S.rows = []; S.cfg = {galao: 0, pacote: 0}; S.error = null; S.missing = false; S.ready = false; S.editing = null; }

  function showNotice() {
    var err = '', warn = '';
    if (S.error) {
      err = S.missing
        ? '<b>Falta criar o banco deste módulo.</b> No Supabase, abra <b>SQL Editor</b>, cole o conteúdo do arquivo <b>gelosuco.sql</b> e clique em <b>Run</b>. Depois recarregue a página.'
        : '<b>Não foi possível carregar os dados.</b> ' + esc(S.error.message || S.error);
    } else if (S.ready && !(S.cfg.galao > 0 && S.cfg.pacote > 0)) {
      warn = '<b>Defina os valores.</b> Informe o valor do galão e do pacote na aba <button type="button" class="gs-link" data-gs-goto="gs-config">Configurações</button> para poder lançar.';
    }
    document.querySelectorAll('[data-gs-notice]').forEach(function (n) {
      var html = err || (n.getAttribute('data-gs-notice') === 'all' ? warn : '');
      n.innerHTML = html;
      n.classList.toggle('hidden', !html);
      n.classList.toggle('gs-notice-err', !!err);
    });
  }

  /* ---------- Anos e agregação ---------- */
  function yearList() {
    var set = {}, cy = new Date().getFullYear();
    set[cy] = 1; set[cy + 1] = 1; set[S.year] = 1;
    S.rows.forEach(function (r) { var y = Number(r.date.slice(0, 4)); if (y) set[y] = 1; });
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }
  function fillYears() {
    var opts = yearList().map(function (y) { return '<option' + (y === S.year ? ' selected' : '') + '>' + y + '</option>'; }).join('');
    ['gsYear', 'gsYearL'].forEach(function (id) { var s = el(id); if (s) { s.innerHTML = opts; s.value = String(S.year); } });
  }
  function agg(year) {
    var a = {qS: zeros(), qG: zeros(), vS: zeros(), vG: zeros(), n: 0};
    S.rows.forEach(function (r) {
      if (Number(r.date.slice(0, 4)) !== year) return;
      var m = Number(r.date.slice(5, 7)) - 1;
      if (m < 0 || m > 11) return;
      a.n++;
      if (r.prod === 'SUCO') { a.qS[m] += r.qty; a.vS[m] += r.total; } else { a.qG[m] += r.qty; a.vG[m] += r.total; }
    });
    return a;
  }

  /* ---------- Gráficos ---------- */
  function theme() { return typeof chartTheme === 'function' ? chartTheme() : {grid: '#edf1f6', tick: '#8a98a8', legend: '#78879a'}; }
  function mkChart(id, cfg) {
    if (S.charts[id]) { S.charts[id].destroy(); S.charts[id] = null; }
    var cv = el(id);
    if (!cv || !window.Chart) return;
    var mx = 0; cfg.data.datasets.forEach(function (d) { d.data.forEach(function (v) { if (v > mx) mx = v; }); });
    if (!mx) cfg.options.scales.y.suggestedMax = 100; /* sem dados: escala limpa em vez de 0,1; 0,2... */
    try { S.charts[id] = new Chart(cv, cfg); } catch (e) { /* um gráfico com problema não derruba a tela */ }
  }
  function baseOpts(c, legend) {
    return {responsive: true, maintainAspectRatio: false,
      plugins: {legend: {display: legend, position: 'bottom', labels: {usePointStyle: true, boxWidth: 7, boxHeight: 7, font: {family: 'DM Sans', size: 10}, color: c.legend, padding: 17}}, tooltip: {callbacks: {}}},
      scales: {x: {grid: {display: false}, ticks: {color: c.tick, font: {size: 10}}}, y: {beginAtZero: true, grid: {color: c.grid}, border: {display: false}, ticks: {color: c.tick, font: {size: 9}, callback: fmtMil}}}};
  }
  function ds(label, data, color) { return {label: label, data: data, backgroundColor: color, borderRadius: 5, maxBarThickness: 26}; }

  /* ---------- Visão geral ---------- */
  function renderGeral() {
    fillYears();
    var a = agg(S.year), vS = sum(a.vS), vG = sum(a.vG), tot = vS + vG, qS = sum(a.qS), qG = sum(a.qG);
    var now = new Date(), mths = S.year === now.getFullYear() ? now.getMonth() + 1 : 12;
    el('gsMTotal').textContent = money(tot);
    el('gsMTotalNote').textContent = a.n + ' lançamento(s) em ' + S.year;
    el('gsMSuco').textContent = money(vS);
    el('gsMSucoNote').textContent = num(qS, 2) + ' galão(ões) · ' + num(qS * GALAO_L, 2) + ' L';
    el('gsMGelo').textContent = money(vG);
    el('gsMGeloNote').textContent = num(qG, 2) + ' pacote(s) · ' + num(qG * PACOTE_KG, 2) + ' kg';
    el('gsMAvg').textContent = money(tot / mths);
    el('gsMAvgNote').textContent = mths === 12 ? 'Média dos 12 meses de ' + S.year : 'Média dos ' + mths + ' mês(es) de ' + S.year + ' até agora';

    var c = theme(), o;
    /* 1) Valores mensais (R$) */
    o = baseOpts(c, true);
    o.plugins.tooltip.callbacks.label = function (x) { return x.dataset.label + ': ' + money(x.raw); };
    mkChart('gsChartValor', {type: 'bar', data: {labels: MES3, datasets: [ds('Suco de laranja', a.vS.map(r2), COR.SUCO), ds('Gelo', a.vG.map(r2), COR.GELO)]}, options: o});
    /* 2) Comparativo anual (R$) — um grupo por ano, suco + gelo empilhados */
    var ys = {}; ys[S.year] = 1;
    S.rows.forEach(function (r) { var y = Number(r.date.slice(0, 4)); if (y) ys[y] = 1; });
    var years = Object.keys(ys).map(Number).sort(function (x, y) { return x - y; });
    var tS = years.map(function (y) { return r2(sum(agg(y).vS)); }), tG = years.map(function (y) { return r2(sum(agg(y).vG)); });
    o = baseOpts(c, true);
    o.scales.x.stacked = true; o.scales.y.stacked = true;
    o.plugins.tooltip.callbacks.label = function (x) { return x.dataset.label + ': ' + money(x.raw); };
    o.plugins.tooltip.callbacks.footer = function (items) { return 'Total: ' + money(items.reduce(function (s, i) { return s + i.raw; }, 0)); };
    mkChart('gsChartAnual', {type: 'bar', data: {labels: years.map(String), datasets: [ds('Suco de laranja', tS, COR.SUCO), ds('Gelo', tG, COR.GELO)]}, options: o});
    /* 3) Consumo de suco (litros) e 4) consumo de gelo (kg) */
    o = baseOpts(c, false);
    o.plugins.tooltip.callbacks.label = function (x) { return num(x.raw, 2) + ' L (' + num(a.qS[x.dataIndex], 2) + ' galões)'; };
    mkChart('gsChartSuco', {type: 'bar', data: {labels: MES3, datasets: [ds('Suco de laranja (litros)', a.qS.map(function (q) { return r2(q * GALAO_L); }), COR.SUCO)]}, options: o});
    o = baseOpts(c, false);
    o.plugins.tooltip.callbacks.label = function (x) { return num(x.raw, 2) + ' kg (' + num(a.qG[x.dataIndex], 2) + ' pacotes)'; };
    mkChart('gsChartGelo', {type: 'bar', data: {labels: MES3, datasets: [ds('Gelo (kg)', a.qG.map(function (q) { return r2(q * PACOTE_KG); }), COR.GELO)]}, options: o});

    /* Tabela resumo mensal */
    var rows = MES.map(function (m, i) {
      var t = a.vS[i] + a.vG[i], dash = function (v, f) { return v ? f(v) : '—'; };
      return '<tr><td class="td-main">' + m + '</td><td>' + dash(a.qS[i], function (v) { return num(v, 2); }) + '</td><td>' + dash(a.qS[i], function (v) { return num(v * GALAO_L, 2); }) +
        '</td><td>' + dash(a.qG[i], function (v) { return num(v, 2); }) + '</td><td>' + dash(a.qG[i], function (v) { return num(v * PACOTE_KG, 2); }) +
        '</td><td class="money">' + dash(a.vS[i], money) + '</td><td class="money">' + dash(a.vG[i], money) + '</td><td class="money">' + dash(t, money) + '</td></tr>';
    }).join('');
    el('gsSummaryBody').innerHTML = rows;
    el('gsSummaryFoot').innerHTML = '<tr><td>Total de ' + S.year + '</td><td>' + num(qS, 2) + '</td><td>' + num(qS * GALAO_L, 2) + '</td><td>' + num(qG, 2) + '</td><td>' + num(qG * PACOTE_KG, 2) +
      '</td><td class="money">' + money(vS) + '</td><td class="money">' + money(vG) + '</td><td class="money">' + money(tot) + '</td></tr>';
  }

  /* ---------- Lançamentos ---------- */
  function renderLanc() {
    fillYears();
    var fm = el('gsFMonth');
    if (!fm.options.length) fm.innerHTML = '<option value="all">Todos os meses</option>' + MES.map(function (m, i) { return '<option value="' + i + '">' + m + '</option>'; }).join('');
    var m = fm.value, p = el('gsFProd').value;
    var arr = S.rows.filter(function (r) {
      return Number(r.date.slice(0, 4)) === S.year && (m === 'all' || Number(r.date.slice(5, 7)) - 1 === Number(m)) && (p === 'all' || r.prod === p);
    }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    el('gsCount').textContent = arr.length + ' registro(s) • ' + money(arr.reduce(function (s, r) { return s + r.total; }, 0));
    el('gsBody').innerHTML = arr.length ? arr.map(function (r) {
      return '<tr><td>' + dfmt(r.date) + '</td><td><span class="gs-tag ' + (r.prod === 'SUCO' ? 'suco' : 'gelo') + '">' + nameOf(r.prod) + '</span></td><td>' + qtyText(r.prod, r.qty) +
        '</td><td>' + useText(r.prod, r.qty) + '</td><td class="money">' + money(r.unit) + '</td><td class="money">' + money(r.total) + '</td><td class="gs-obs">' + esc(r.note || '—') +
        '</td><td><button class="action-btn" title="Editar" data-gs-edit="' + esc(r.id) + '">✎</button><button class="action-btn" title="Excluir" data-gs-del="' + esc(r.id) + '">×</button></td></tr>';
    }).join('') : '<tr><td colspan="8" class="empty-row">Nenhum lançamento encontrado. Clique em “Novo lançamento” para cadastrar.</td></tr>';
  }

  /* ---------- Configurações ---------- */
  function renderConfig() {
    el('gsCfgGalao').value = S.cfg.galao || '';
    el('gsCfgPacote').value = S.cfg.pacote || '';
    cfgCalc();
  }
  function cfgCalc() {
    var g = Number(el('gsCfgGalao').value) || 0, p = Number(el('gsCfgPacote').value) || 0;
    el('gsCfgLitro').textContent = money(g / GALAO_L);
    el('gsCfgKg').textContent = money(p / PACOTE_KG);
  }
  async function saveCfg() {
    if (S.error) return note('O banco do módulo ainda não está disponível. Veja o aviso no topo da tela.');
    var gv = el('gsCfgGalao').value, pv = el('gsCfgPacote').value, g = Number(gv), p = Number(pv);
    if (gv === '' || pv === '' || !(g >= 0) || !(p >= 0)) return note('Informe o valor do galão e do pacote.');
    var r = await db.from('gs_config').upsert({user_id: state.ownerId, valor_galao: r2(g), valor_pacote: r2(p), updated_at: new Date().toISOString()});
    if (r.error) return note('Erro ao salvar: ' + r.error.message);
    S.cfg = {galao: r2(g), pacote: r2(p)};
    showNotice(); renderConfig();
    note('Valores salvos. Valem para os próximos lançamentos.');
  }

  /* ---------- Formulário de lançamento ---------- */
  function unitForForm() {
    var p = el('gsProd').value;
    if (S.editing && S.editing.prod === p) return S.editing.unit;
    return cfgPrice(p);
  }
  function updatePreview() {
    var p = el('gsProd').value, q = Number(el('gsQty').value) || 0, u = unitForForm();
    el('gsQtyLabel').textContent = p === 'SUCO' ? 'Quantidade de galões (5 L cada)' : 'Quantidade de pacotes (20 kg cada)';
    var box = el('gsPreview');
    if (!(u > 0)) { box.innerHTML = '<b>Defina o valor ' + (p === 'SUCO' ? 'do galão' : 'do pacote') + ' na aba Configurações.</b>'; box.classList.add('warn'); return; }
    box.classList.remove('warn');
    box.innerHTML = 'Consumo: <b>' + (q ? useText(p, q) : '—') + '</b> · Valor unitário: <b>' + money(u) + '</b> · Total: <b>' + money(r2(q * u)) + '</b>';
  }
  function openModal(row) {
    if (S.error) return note('O banco do módulo ainda não está disponível. Veja o aviso no topo da tela.');
    S.editing = row || null;
    el('gsForm').reset();
    el('gsId').value = row ? row.id : '';
    el('gsDate').value = row ? row.date : isoToday();
    el('gsProd').value = row ? row.prod : 'SUCO';
    el('gsQty').value = row ? row.qty : '';
    el('gsNote').value = row ? row.note : '';
    el('gsModalTitle').textContent = row ? 'Editar lançamento' : 'Novo lançamento';
    updatePreview();
    el('gsModal').classList.remove('hidden');
  }
  function closeModal() { el('gsModal').classList.add('hidden'); S.editing = null; }
  async function saveEntry(ev) {
    ev.preventDefault();
    var id = el('gsId').value, date = el('gsDate').value, p = el('gsProd').value, q = Number(el('gsQty').value), u = unitForForm();
    if (!date || !(q > 0)) return note('Confira a data e a quantidade.');
    if (!(u > 0)) return note('Defina o valor ' + (p === 'SUCO' ? 'do galão' : 'do pacote') + ' na aba Configurações.');
    var row = {user_id: state.ownerId, data: date, produto: p, quantidade: q, valor_unitario: u, valor_total: r2(q * u), observacao: el('gsNote').value.trim() || null};
    var r = id ? await db.from('gs_lancamentos').update(row).eq('id', id) : await db.from('gs_lancamentos').insert(row);
    if (r.error) return note('Erro ao salvar: ' + r.error.message);
    var y = Number(date.slice(0, 4)); if (y) S.year = y;
    closeModal();
    await load();
    note(id ? 'Lançamento atualizado.' : 'Lançamento cadastrado.');
  }
  async function delEntry(id) {
    var r0 = S.rows.find(function (r) { return r.id === id; });
    if (!r0) return;
    if (!confirm('Excluir o lançamento de ' + nameOf(r0.prod).toLowerCase() + ' de ' + dfmt(r0.date) + '? Esta ação não pode ser desfeita.')) return;
    var r = await db.from('gs_lancamentos').delete().eq('id', id);
    if (r.error) return note('Erro ao excluir: ' + r.error.message);
    await load();
    note('Lançamento excluído.');
  }

  /* ---------- Render por página ---------- */
  function render(page) {
    showNotice();
    if (page === 'gs-geral') renderGeral();
    else if (page === 'gs-lancamentos') renderLanc();
    else if (page === 'gs-config') renderConfig();
  }
  function rerender() { var p = window.Modulos && window.Modulos.page && window.Modulos.page(); if (p && p.indexOf('gs-') === 0) render(p); }

  /* ---------- Eventos ---------- */
  function on(id, ev, fn) { var e = el(id); if (e) e.addEventListener(ev, fn); }
  function init() {
    ['gsYear', 'gsYearL'].forEach(function (id) { on(id, 'change', function () { S.year = Number(el(id).value) || S.year; rerender(); }); });
    on('gsFMonth', 'change', renderLanc); on('gsFProd', 'change', renderLanc);
    on('gsCfgGalao', 'input', cfgCalc); on('gsCfgPacote', 'input', cfgCalc);
    on('gsCfgSave', 'click', saveCfg);
    on('gsForm', 'submit', saveEntry);
    on('gsProd', 'change', updatePreview); on('gsQty', 'input', updatePreview);
    on('gsClose', 'click', closeModal); on('gsCancel', 'click', closeModal);
    on('gsModal', 'click', function (e) { if (e.target === el('gsModal')) closeModal(); });
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-gs-new],[data-gs-edit],[data-gs-del],[data-gs-goto]');
      if (!t) return;
      if (t.hasAttribute('data-gs-new')) openModal(null);
      else if (t.hasAttribute('data-gs-edit')) openModal(S.rows.find(function (r) { return r.id === t.getAttribute('data-gs-edit'); }) || null);
      else if (t.hasAttribute('data-gs-del')) delEntry(t.getAttribute('data-gs-del'));
      else if (t.hasAttribute('data-gs-goto') && window.navigate) window.navigate(t.getAttribute('data-gs-goto'));
    });
    if (window.Tema) window.Tema.onChange(function () { var p = window.Modulos && window.Modulos.page && window.Modulos.page(); if (p === 'gs-geral') renderGeral(); });
  }
  init();

  window.GeloSuco = {load: load, reset: reset, render: render};
})();
