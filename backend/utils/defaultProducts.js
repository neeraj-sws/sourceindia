// The small selection shown on the website products page when nothing is searched or filtered.
// ELCINA members' products first, then the others. Inside each group: featured / gold first, then newest,
// and the companies take turns (one product each per round) so one seller never fills the page.
// At most DEFAULT_PAGE_SIZE x DEFAULT_MAX_PAGES products (20 x 10). Kept in memory for a few minutes.
const sequelize = require('../config/database');

const DEFAULT_PAGE_SIZE = 20;
const DEFAULT_MAX_PAGES = 10;
const CACHE_MS = 5 * 60 * 1000;
let cache = null;

const roundRobinByCompany = (rows) => {
  const queues = new Map();
  rows.forEach((row) => {
    if (!queues.has(row.company_id)) queues.set(row.company_id, []);
    queues.get(row.company_id).push(row.id);
  });
  const lists = [...queues.values()];
  const out = [];
  for (let round = 0; lists.some((list) => list.length > round); round += 1) {
    lists.forEach((list) => { if (list.length > round) out.push(list[round]); });
  }
  return out;
};

const loadDefaultProducts = async () => {
  const [rows] = await sequelize.query(
    `SELECT p.product_id AS id, p.company_id, (u.elcina_member = 1) AS is_member
       FROM products p
       JOIN users u ON u.user_id = p.user_id
      WHERE p.is_delete = 0 AND p.is_approve = 1 AND p.status = 1
        AND u.is_delete = 0 AND u.is_approve = 1 AND u.status = 1
      ORDER BY (u.elcina_member = 1) DESC, p.is_featured DESC, p.is_gold DESC, p.created_at DESC, p.product_id DESC
      LIMIT 4000`
  );
  const members = rows.filter((row) => Number(row.is_member) === 1);
  const others = rows.filter((row) => Number(row.is_member) !== 1);
  const ids = [...roundRobinByCompany(members), ...roundRobinByCompany(others)]
    .slice(0, DEFAULT_PAGE_SIZE * DEFAULT_MAX_PAGES);
  const [[{ total }]] = await sequelize.query(
    `SELECT COUNT(*) AS total FROM products p JOIN users u ON u.user_id = p.user_id
      WHERE p.is_delete = 0 AND p.is_approve = 1 AND p.status = 1 AND u.is_delete = 0 AND u.is_approve = 1 AND u.status = 1`
  );
  return { ids: ids.map(Number), fullTotal: Number(total) || ids.length };
};

const getDefaultProducts = async () => {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = await loadDefaultProducts();
  cache = { at: Date.now(), value };
  return value;
};

// The products of one page of the default selection (default_page=1..10); the whole selection when no page is given.
const getDefaultPageIds = async (page) => {
  const { ids } = await getDefaultProducts();
  const n = parseInt(page, 10);
  if (!n || n < 1) return ids;
  return ids.slice((n - 1) * DEFAULT_PAGE_SIZE, n * DEFAULT_PAGE_SIZE);
};

module.exports = { getDefaultProducts, getDefaultPageIds, DEFAULT_PAGE_SIZE, DEFAULT_MAX_PAGES };
