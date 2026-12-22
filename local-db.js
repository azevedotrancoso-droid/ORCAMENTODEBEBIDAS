/* Banco local para teste OFFLINE — substitui o Supabase.
 * - Sem login: o sistema entra direto, como um usuário local.
 * - Os dados ficam no localStorage deste navegador (chave "ob-local-db-v1").
 * - Implementa só o que o sistema usa: from().select/insert/update/delete/upsert + eq/lte/in/order/single/maybeSingle, rpc e auth.
 * - Para limpar tudo: Relatórios > restaurar backup vazio, ou apague os dados do site no navegador.
 * - Para voltar ao Supabase: troque este arquivo pelo script do Supabase no index.html e recoloque a tela de login.
 */
(function () {
  'use strict';
  var KEY = 'ob-local-db-v1';
  var USER = {id: 'local-user', email: 'Dados salvos neste navegador', user_metadata: {nome: 'Teste'}};
  var SESSION = {user: USER, access_token: 'local'};
  var CONFLICT = {orc_config: ['user_id'], orc_orcamento_mes: ['user_id', 'ano', 'mes']};
  var store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { store = {}; }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} }
  function tbl(n) { return store[n] || (store[n] = []); }
  function clone(o) { return o === undefined ? o : JSON.parse(JSON.stringify(o)); }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function fresh(p) { return Object.assign({id: uid(), created_at: new Date().toISOString()}, clone(p)); }

  function Query(table) {
    this.t = table; this.op = 'select'; this.payload = null;
    this.filters = []; this.sort = null; this.one = null; this.ret = true;
  }
  Query.prototype.select = function () { this.ret = true; return this; };
  Query.prototype.insert = function (p) { this.op = 'insert'; this.payload = p; this.ret = false; return this; };
  Query.prototype.update = function (p) { this.op = 'update'; this.payload = p; this.ret = false; return this; };
  Query.prototype.upsert = function (p) { this.op = 'upsert'; this.payload = p; this.ret = false; return this; };
  Query.prototype.delete = function () { this.op = 'delete'; this.ret = false; return this; };
  Query.prototype.eq = function (c, v) { this.filters.push(function (r) { return r[c] === v; }); return this; };
  Query.prototype.lte = function (c, v) { this.filters.push(function (r) { return r[c] != null && r[c] <= v; }); return this; };
  Query.prototype.in = function (c, arr) { this.filters.push(function (r) { return arr.indexOf(r[c]) >= 0; }); return this; };
  Query.prototype.order = function (c, o) { this.sort = {c: c, asc: !(o && o.ascending === false)}; return this; };
  Query.prototype.single = function () { this.one = 'single'; return this; };
  Query.prototype.maybeSingle = function () { this.one = 'maybe'; return this; };
  Query.prototype.then = function (ok, bad) { return Promise.resolve(this.run()).then(ok, bad); };
  Query.prototype.run = function () {
    try {
      var self = this, rows = tbl(this.t), out = [];
      var match = function (r) { return self.filters.every(function (f) { return f(r); }); };
      if (this.op === 'select') {
        out = rows.filter(match);
      } else if (this.op === 'insert') {
        [].concat(this.payload).forEach(function (p) { var r = fresh(p); rows.push(r); out.push(r); });
      } else if (this.op === 'update') {
        rows.forEach(function (r) { if (match(r)) { Object.assign(r, clone(self.payload)); out.push(r); } });
      } else if (this.op === 'delete') {
        store[this.t] = rows.filter(function (r) { var m = match(r); if (m) out.push(r); return !m; });
      } else if (this.op === 'upsert') {
        var keys = CONFLICT[this.t] || ['id'];
        [].concat(this.payload).forEach(function (p) {
          var has = keys.every(function (k) { return p[k] !== undefined; });
          var ex = has ? rows.find(function (r) { return keys.every(function (k) { return r[k] === p[k]; }); }) : null;
          if (ex) { Object.assign(ex, clone(p)); out.push(ex); } else { var r = fresh(p); rows.push(r); out.push(r); }
        });
      }
      if (this.op !== 'select') save();
      out = clone(out);
      if (this.sort) {
        var c = this.sort.c, d = this.sort.asc ? 1 : -1;
        out.sort(function (a, b) { var x = a[c], y = b[c]; return x === y ? 0 : (x == null ? 1 : y == null ? -1 : (x < y ? -d : d)); });
      }
      var data = (this.op !== 'select' && !this.ret) ? null : out;
      if (this.one && data) {
        if (this.one === 'maybe') data = data[0] || null;
        else if (data.length === 1) data = data[0];
        else return {data: null, error: {message: 'Esperado 1 registro, encontrado ' + data.length}};
      }
      return {data: data, error: null};
    } catch (e) {
      return {data: null, error: {message: e.message || String(e)}};
    }
  };

  var auth = {
    signInWithPassword: function () { return Promise.resolve({data: {session: SESSION, user: USER}, error: null}); },
    signUp: function () { return Promise.resolve({data: {session: SESSION, user: USER}, error: null}); },
    signOut: function () { return Promise.resolve({error: null}); },
    getSession: function () { return Promise.resolve({data: {session: SESSION}, error: null}); },
    onAuthStateChange: function (cb) {
      /* Entra direto, sem tela de login — espera a página carregar por inteiro. */
      var fire = function () { cb('INITIAL_SESSION', SESSION); };
      if (document.readyState === 'complete') setTimeout(fire, 0); else window.addEventListener('load', fire);
      return {data: {subscription: {unsubscribe: function () {}}}};
    }
  };

  window.supabase = {
    createClient: function () {
      return {
        from: function (t) { return new Query(t); },
        rpc: function () { return Promise.resolve({data: USER.id, error: null}); },
        auth: auth
      };
    }
  };
})();
