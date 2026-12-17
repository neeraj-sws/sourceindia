// Indexes the /products page needs for the city + category filters
// (users.city, products.item_category_id, products.item_subcategory_id).
// Added once at start-up when no index starts with that column yet. Logged, never fatal.
const LOCATION_INDEXES = [
  { table: 'users', column: 'city', name: 'idx_users_city' },
  { table: 'products', column: 'item_category_id', name: 'idx_products_item_category_id' },
  { table: 'products', column: 'item_subcategory_id', name: 'idx_products_item_subcategory_id' },
];

const ensureLocationIndexes = async (sequelize) => {
  const added = [];
  for (const { table, column, name } of LOCATION_INDEXES) {
    try {
      const [existing] = await sequelize.query(
        `SHOW INDEX FROM \`${table}\` WHERE Column_name = ? AND Seq_in_index = 1`,
        { replacements: [column] }
      );
      if (existing.length) continue;
      await sequelize.query(`ALTER TABLE \`${table}\` ADD INDEX \`${name}\` (\`${column}\`)`);
      added.push(name);
    } catch (err) {
      console.warn(`[location-indexes] ${table}.${column}: ${err.message}`);
    }
  }
  return added;
};

module.exports = { LOCATION_INDEXES, ensureLocationIndexes };
