/*
  Configuração pública do Supabase.
  A chave abaixo é "publishable": foi feita para ficar no navegador.
  Quem protege os dados são as regras de Row Level Security do banco
  (veja supabase/migrations). Nunca coloque aqui a chave secreta (service_role / sb_secret_).
*/
window.APP_CONFIG = Object.freeze({
  SUPABASE_URL: "https://xwldstswbebrrfnsfnsz.supabase.co",
  SUPABASE_KEY: "sb_publishable_3zuGV6oy8yDzVotu8OktWw_gaUxt88g",
});
