/* Módulo "Gelo e Suco de Laranja"
 * - Lançamentos de suco de laranja (galão FIXO de 5 litros) e de gelo em cubo ou em escama (peso do saco e valor configuráveis).
 * - Visão geral com consumo e valores por mês e por ano; aba de Configurações com o valor do galão, e o peso e o valor de cada saco de gelo.
 * - Cada lançamento guarda o valor unitário da época: mudar o valor nas Configurações vale só para os próximos lançamentos.
 * - Dados no Supabase (tabelas gs_lancamentos e gs_config — veja gelosuco.sql), compartilhados no mesmo workspace do site.
 * - Carregado ANTES do script.js; usa as globais dele (db, state, toast, chartTheme) só em tempo de uso.
 */
(function () {
  'use strict';

  var GALAO_L = 5;     /* suco de laranja: galão fixo de 5 litros */
  var PESO_PADRAO = 20; /* kg: peso inicial do saco e dos lançamentos antigos, sem tipo */
  var MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  var MES3 = MES.map(function (m) { return m.slice(0, 3); });
  var COR = {SUCO: '#f26a1b', GELO: '#5fb8e6', CUBO: '#2f8fc4', ESCAMA: '#9adcf2', ANTIGO: '#a9b4c0'};
  var CFG0 = {galao: 0, cubo: 0, escama: 0, pesoCubo: PESO_PADRAO, pesoEscama: PESO_PADRAO};
  var NOMES = {SUCO: 'Suco de laranja', CUBO: 'Gelo em cubo', ESCAMA: 'Gelo em escama', GELO: 'Gelo (sem tipo)'};
  var S = {rows: [], cfg: Object.assign({}, CFG0), error: null, missing: false, ready: false, year: new Date().getFullYear(), charts: {}, editing: null};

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

  /* prod na tela: SUCO, CUBO, ESCAMA ou GELO (lançamento antigo sem tipo). No banco, gelo = produto GELO + tipo_gelo. */
  function nameOf(p) { return NOMES[p] || 'Gelo'; }
  function cfgPrice(p) { return p === 'SUCO' ? S.cfg.galao : p === 'CUBO' ? S.cfg.cubo : p === 'ESCAMA' ? S.cfg.escama : 0; }
  function cfgPeso(p) { return p === 'CUBO' ? S.cfg.pesoCubo : p === 'ESCAMA' ? S.cfg.pesoEscama : PESO_PADRAO; }
  function qtyText(p, q) {
    var one = Math.abs(q - 1) < 1e-9;
    return num(q, 2) + ' ' + (p === 'SUCO' ? (one ? 'galão' : 'galões') : (one ? 'saco' : 'sacos'));
  }
  function useText(p, q, peso) { return p === 'SUCO' ? num(q * GALAO_L, 2) + ' L' : num(q * peso, 2) + ' kg'; }
  function norm(r) {
    var prod = r.produto === 'SUCO' ? 'SUCO' : (r.tipo_gelo === 'CUBO' || r.tipo_gelo === 'ESCAMA' ? r.tipo_gelo : 'GELO');
    return {id: r.id, date: String(r.data || '').slice(0, 10), prod: prod, qty: Number(r.quantidade) || 0,
      peso: Number(r.peso_kg) || PESO_PADRAO,
      unit: Number(r.valor_unitario) || 0, total: Number(r.valor_total) || 0, note: r.observacao || ''};
  }
  function readCfg(d) {
    d = d || {};
    return {galao: Number(d.valor_galao) || 0, cubo: Number(d.valor_cubo) || 0, escama: Number(d.valor_escama) || 0,
      pesoCubo: Number(d.peso_cubo) || PESO_PADRAO, pesoEscama: Number(d.peso_escama) || PESO_PADRAO};
  }

  /* ---------- Carregar / limpar ---------- */
  async function load() {
    try {
      var a = await db.from('gs_lancamentos').select('*').order('data', {ascending: false});
      if (a.error) throw a.error;
      var b = await db.from('gs_config').select('user_id,valor_galao,valor_cubo,valor_escama,peso_cubo,peso_escama').maybeSingle();
      if (b.error) throw b.error;
      S.rows = (a.data || []).map(norm);
      S.cfg = readCfg(b.data);
      S.error = null; S.missing = false;
    } catch (e) {
      S.rows = []; S.cfg = Object.assign({}, CFG0); S.error = e || {message: 'erro desconhecido'};
      S.missing = /42P01|PGRST205|does not exist|schema cache|Could not find the table/i.test(String((e && e.message) || '') + ' ' + String((e && e.code) || ''));
    }
    S.ready = true;
    var p = window.Modulos && window.Modulos.page && window.Modulos.page();
    if (p && p.indexOf('gs-') === 0) render(p); else showNotice();
  }
  function reset() { S.rows = []; S.cfg = Object.assign({}, CFG0); S.error = null; S.missing = false; S.ready = false; S.editing = null; }

  function showNotice() {
    var err = '', warn = '';
    if (S.error) {
      err = S.missing
        ? '<b>Falta atualizar o banco deste módulo.</b> No Supabase, abra <b>SQL Editor</b>, cole o conteúdo do arquivo <b>gelosuco.sql</b> e clique em <b>Run</b>. Depois recarregue a página.'
        : '<b>Não foi possível carregar os dados.</b> ' + esc(S.error.message || S.error);
    } else if (S.ready && !(S.cfg.galao > 0 && S.cfg.cubo > 0 && S.cfg.escama > 0)) {
      warn = '<b>Defina os valores.</b> Informe o valor do galão e dos sacos de gelo na aba <button type="button" class="gs-link" data-gs-goto="gs-config">Configurações</button> para poder lançar.';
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
    var a = {qS: zeros(), qC: zeros(), qE: zeros(), kC: zeros(), kE: zeros(), kA: zeros(), kG: zeros(), vS: zeros(), vG: zeros(), qA: 0, n: 0};
    S.rows.forEach(function (r) {
      if (Number(r.date.slice(0, 4)) !== year) return;
      var m = Number(r.date.slice(5, 7)) - 1;
      if (m < 0 || m > 11) return;
      a.n++;
      if (r.prod === 'SUCO') { a.qS[m] += r.qty; a.vS[m] += r.total; return; }
      var kg = r.qty * r.peso;
      a.kG[m] += kg; a.vG[m] += r.total;
      if (r.prod === 'CUBO') { a.qC[m] += r.qty; a.kC[m] += kg; }
      else if (r.prod === 'ESCAMA') { a.qE[m] += r.qty; a.kE[m] += kg; }
      else { a.qA += r.qty; a.kA[m] += kg; }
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
    var a = agg(S.year), vS = sum(a.vS), vG = sum(a.vG), tot = vS + vG, qS = sum(a.qS), qC = sum(a.qC), qE = sum(a.qE), kG = sum(a.kG);
    var now = new Date(), mths = S.year === now.getFullYear() ? now.getMonth() + 1 : 12;
    el('gsMTotal').textContent = money(tot);
    el('gsMTotalNote').textContent = a.n + ' lançamento(s) em ' + S.year;
    el('gsMSuco').textContent = money(vS);
    el('gsMSucoNote').textContent = num(qS, 2) + ' galão(ões) · ' + num(qS * GALAO_L, 2) + ' L';
    el('gsMGelo').textContent = money(vG);
    el('gsMGeloNote').textContent = 'Cubo ' + num(qC, 2) + ' · Escama ' + num(qE, 2) + (a.qA ? ' · Sem tipo ' + num(a.qA, 2) : '') + ' saco(s) · ' + num(kG, 2) + ' kg';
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
    o = baseOpts(c, true);
    o.scales.x.stacked = true; o.scales.y.stacked = true;
    o.plugins.tooltip.callbacks.label = function (x) { return x.dataset.label + ': ' + num(x.raw, 2) + ' kg'; };
    var sets = [ds('Cubo (kg)', a.kC.map(r2), COR.CUBO), ds('Escama (kg)', a.kE.map(r2), COR.ESCAMA)];
    if (a.qA) sets.push(ds('Sem tipo (kg)', a.kA.map(r2), COR.ANTIGO));
    mkChart('gsChartGelo', {type: 'bar', data: {labels: MES3, datasets: sets}, options: o});

    /* Tabela resumo mensal */
    var rows = MES.map(function (m, i) {
      var t = a.vS[i] + a.vG[i], dash = function (v, f) { return v ? f(v) : '—'; };
      return '<tr><td class="td-main">' + m + '</td><td>' + dash(a.qS[i], function (v) { return num(v, 2); }) + '</td><td>' + dash(a.qS[i], function (v) { return num(v * GALAO_L, 2); }) +
        '</td><td>' + dash(a.qC[i], function (v) { return num(v, 2); }) + '</td><td>' + dash(a.qE[i], function (v) { return num(v, 2); }) + '</td><td>' + dash(a.kG[i], function (v) { return num(v, 2); }) +
        '</td><td class="money">' + dash(a.vS[i], money) + '</td><td class="money">' + dash(a.vG[i], money) + '</td><td class="money">' + dash(t, money) + '</td></tr>';
    }).join('');
    el('gsSummaryBody').innerHTML = rows;
    el('gsSummaryFoot').innerHTML = '<tr><td>Total de ' + S.year + '</td><td>' + num(qS, 2) + '</td><td>' + num(qS * GALAO_L, 2) + '</td><td>' + num(qC, 2) + '</td><td>' + num(qE, 2) + '</td><td>' + num(kG, 2) +
      '</td><td class="money">' + money(vS) + '</td><td class="money">' + money(vG) + '</td><td class="money">' + money(tot) + '</td></tr>';
  }

  /* ---------- Lançamentos ---------- */
  function renderLanc() {
    fillYears();
    var fm = el('gsFMonth');
    if (!fm.options.length) fm.innerHTML = '<option value="all">Todos os meses</option>' + MES.map(function (m, i) { return '<option value="' + i + '">' + m + '</option>'; }).join('');
    var m = fm.value, p = el('gsFProd').value;
    var arr = S.rows.filter(function (r) {
      return Number(r.date.slice(0, 4)) === S.year && (m === 'all' || Number(r.date.slice(5, 7)) - 1 === Number(m)) && (p === 'all' || r.prod === p || (p === 'GELO' && r.prod !== 'SUCO'));
    }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    el('gsCount').textContent = arr.length + ' registro(s) • ' + money(arr.reduce(function (s, r) { return s + r.total; }, 0));
    el('gsBody').innerHTML = arr.length ? arr.map(function (r) {
      return '<tr><td>' + dfmt(r.date) + '</td><td><span class="gs-tag ' + (r.prod === 'SUCO' ? 'suco' : 'gelo') + '">' + nameOf(r.prod) + '</span></td><td>' + qtyText(r.prod, r.qty) +
        '</td><td>' + useText(r.prod, r.qty, r.peso) + '</td><td class="money">' + money(r.unit) + '</td><td class="money">' + money(r.total) + '</td><td class="gs-obs">' + esc(r.note || '—') +
        '</td><td><button class="action-btn" title="Editar" data-gs-edit="' + esc(r.id) + '">✎</button><button class="action-btn" title="Excluir" data-gs-del="' + esc(r.id) + '">×</button></td></tr>';
    }).join('') : '<tr><td colspan="8" class="empty-row">Nenhum lançamento encontrado. Clique em “Novo lançamento” para cadastrar.</td></tr>';
  }

  /* ---------- Configurações ---------- */
  var CAMPOS = {gsCfgGalao: 'galao', gsCfgCubo: 'cubo', gsCfgEscama: 'escama', gsCfgPesoCubo: 'pesoCubo', gsCfgPesoEscama: 'pesoEscama'};
  function renderConfig() {
    Object.keys(CAMPOS).forEach(function (id) { el(id).value = S.cfg[CAMPOS[id]] || ''; });
    cfgCalc();
  }
  function cfgVal(id) { return Number(el(id).value) || 0; }
  function cfgCalc() {
    var pc = cfgVal('gsCfgPesoCubo'), pe = cfgVal('gsCfgPesoEscama');
    el('gsCfgLitro').textContent = money(cfgVal('gsCfgGalao') / GALAO_L);
    el('gsCfgKgCubo').textContent = money(pc ? cfgVal('gsCfgCubo') / pc : 0);
    el('gsCfgKgEscama').textContent = money(pe ? cfgVal('gsCfgEscama') / pe : 0);
  }
  async function saveCfg() {
    if (S.error) return note('O banco do módulo ainda não está disponível. Veja o aviso no topo da tela.');
    var ok = Object.keys(CAMPOS).every(function (id) { return el(id).value !== '' && cfgVal(id) >= 0; });
    if (!ok) return note('Preencha todos os valores e pesos.');
    if (!(r2(cfgVal('gsCfgPesoCubo')) > 0 && r2(cfgVal('gsCfgPesoEscama')) > 0)) return note('O peso do saco precisa ser maior que zero.');
    var row = {user_id: state.ownerId, valor_galao: r2(cfgVal('gsCfgGalao')), valor_cubo: r2(cfgVal('gsCfgCubo')), valor_escama: r2(cfgVal('gsCfgEscama')),
      peso_cubo: r2(cfgVal('gsCfgPesoCubo')), peso_escama: r2(cfgVal('gsCfgPesoEscama')), updated_at: new Date().toISOString()};
    var r = await db.from('gs_config').upsert(row);
    if (r.error) return note('Erro ao salvar: ' + r.error.message);
    S.cfg = readCfg(row);
    showNotice(); renderConfig();
    note('Configurações salvas. Valem para os próximos lançamentos.');
  }

  /* ---------- Formulário de lançamento ---------- */
  /* Valor e peso ficam gravados no lançamento. Ao editar, mantém os da época;
   * classificar um lançamento antigo (sem tipo) como cubo ou escama também não mexe neles. */
  function keeps(p) { var e = S.editing; return !!e && (e.prod === p || (e.prod === 'GELO' && p !== 'SUCO')); }
  function unitForForm() { var p = el('gsProd').value; return keeps(p) ? S.editing.unit : cfgPrice(p); }
  function pesoForForm() { var p = el('gsProd').value; return keeps(p) ? S.editing.peso : cfgPeso(p); }
  function falta(p) { return 'Defina o valor ' + (p === 'SUCO' ? 'do galão' : 'do saco de ' + nameOf(p).toLowerCase()) + ' na aba Configurações.'; }
  function updatePreview() {
    var p = el('gsProd').value, q = Number(el('gsQty').value) || 0, u = unitForForm(), kg = pesoForForm();
    el('gsQtyLabel').textContent = p === 'SUCO' ? 'Quantidade de galões (5 L cada)' : 'Quantidade de sacos (' + num(kg, 2) + ' kg cada)';
    var box = el('gsPreview');
    if (!(u > 0) && !keeps(p)) { box.innerHTML = '<b>' + falta(p) + '</b>'; box.classList.add('warn'); return; }
    box.classList.remove('warn');
    box.innerHTML = 'Consumo: <b>' + (q ? useText(p, q, kg) : '—') + '</b> · Valor unitário: <b>' + money(u) + '</b> · Total: <b>' + money(r2(q * u)) + '</b>';
  }
  function openModal(row) {
    if (S.error) return note('O banco do módulo ainda não está disponível. Veja o aviso no topo da tela.');
    S.editing = row || null;
    el('gsForm').reset();
    el('gsId').value = row ? row.id : '';
    el('gsDate').value = row ? row.date : isoToday();
    var antigo = el('gsProd').querySelector('option[value="GELO"]');
    antigo.hidden = antigo.disabled = !(row && row.prod === 'GELO');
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
    if (!(u > 0) && !keeps(p)) return note(falta(p));
    var row = {user_id: state.ownerId, data: date, produto: p === 'SUCO' ? 'SUCO' : 'GELO', tipo_gelo: p === 'CUBO' || p === 'ESCAMA' ? p : null,
      peso_kg: p === 'SUCO' ? null : pesoForForm(), quantidade: q, valor_unitario: u, valor_total: r2(q * u), observacao: el('gsNote').value.trim() || null};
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
    Object.keys(CAMPOS).forEach(function (id) { on(id, 'input', cfgCalc); });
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
