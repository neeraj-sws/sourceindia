const { Op, fn, col } = require('sequelize');
const sequelize = require('../config/database');
const https = require('https'); // built-in Node.js, no install needed
const Countries = require('../models/Countries');
const States = require('../models/States');
const Cities = require('../models/Cities');
const Products = require('../models/Products');
const Users = require('../models/Users');
const CompanyInfo = require('../models/CompanyInfo');
const Categories = require('../models/Categories');

exports.getAllCountries = async (req, res) => {
  try {
    const countries = await Countries.findAll({ order: [['id', 'ASC']] });
    res.json(countries);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getAllStates = async (req, res) => {
  try {
    const states = await States.findAll({ order: [['id', 'ASC']] });
    res.json(states);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getAllCities = async (req, res) => {
  try {
    const cities = await Cities.findAll({ order: [['id', 'ASC']] });
    res.json(cities);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getStatesByCountry = async (req, res) => {
  try {
    const { country_id } = req.params;

    const {
      category_ids,
      subcategory_ids,
      item_category_ids,
      item_subcategory_ids
    } = req.query;

    if (!country_id) {
      return res.status(400).json({ error: 'country_id is required' });
    }

    // Fetch all states of the country
    const states = await States.findAll({
      where: { country_id },
      order: [['id', 'ASC']],
    });

    // Product counts grouped by users.state
    const productCounts = await Products.findAll({
      attributes: [
        [col('Users.state'), 'state_id'],
        [fn('COUNT', col('Products.product_id')), 'count'],
      ],
      include: [
        {
          model: Users,
          as: 'Users',
          attributes: [],
          where: {
            country: country_id,
            status: 1,
            is_approve: 1,
            is_delete: 0,
          },
        },
        ...(category_ids ? [{
          model: Categories,
          as: 'Categories',
          attributes: [],
          where: {
            id: category_ids.split(','),
          },
        }] : []),
      ],
      where: {
        is_delete: 0,
        is_approve: 1,
        status: 1,
        ...(subcategory_ids && { sub_category: subcategory_ids.split(',') }),
        ...(item_category_ids && { item_category_id: item_category_ids.split(',') }),
        ...(item_subcategory_ids && { item_subcategory_id: item_subcategory_ids.split(',') }),
      },
      group: ['Users.state'],
      raw: true,
    });

    // Map product counts by state_id
    const productCountMap = {};
    productCounts.forEach(item => {
      productCountMap[item.state_id] = parseInt(item.count);
    });

    // Company counts grouped by users.state (distinct company_id count)
    // Here, count distinct companies (CompanyInfo.id) whose users are in each state
    const companyCounts = await Users.findAll({
      attributes: [
        'state',
        [fn('COUNT', fn('DISTINCT', col('Users.company_id'))), 'count'],
      ],
      where: {
        country: country_id,
        company_id: { [Op.ne]: null },
        is_delete: 0,
        is_approve: 1,
        status: 1,
        is_seller: 1,
      },
      include: [
        {
          model: CompanyInfo,
          as: 'company_info',
          attributes: [],
          required: true,              // ensures join works as filter
          where: { is_delete: 0 }      // filter companies where company_info.is_delete = 0
        }
      ],
      group: ['state'],
      raw: true,
    });

    // Map company counts by state
    const companyCountMap = {};
    companyCounts.forEach(item => {
      companyCountMap[item.state] = parseInt(item.count);
    });

    // Compose final response with counts
    const modifiedStates = states.map(state => {
      const stateData = state.toJSON();
      return {
        ...stateData,
        product_count: productCountMap[stateData.id] || 0,
        company_count: companyCountMap[stateData.id] || 0,
      };
    });

    res.json(modifiedStates);
  } catch (err) {
    console.error('getStatesByCountry error:', err);
    res.status(500).json({ error: err.message });
  }
};

// Cities that have approved sellers' products, with the product count.
// Used by the /products page: city tabs (top cities) and the "Search City" box (?q=).
// Optional filters keep the counts in step with the category the visitor is on:
//   category_ids, subcategory_ids, item_category_ids, item_subcategory_ids (comma separated)
//   q (city name contains; searches all cities, 0 products allowed), limit (default 15, max 100)
//   ids (comma separated city ids that must always be in the answer, even with 0 products, e.g. the city in the URL)
exports.getProductCities = async (req, res) => {
  try {
    const { category_ids, subcategory_ids, item_category_ids, item_subcategory_ids, q, ids, search, keyword_ids, include_states, state_ids } = req.query;
    const withStates = String(include_states || '') === '1';
    const csv = (value) => String(value).split(',').map((v) => v.trim()).filter(Boolean);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 15, 1), 100);

    const productWhere = {
      is_delete: 0,
      is_approve: 1,
      status: 1,
      ...(category_ids && { category: csv(category_ids) }),
      ...(subcategory_ids && { sub_category: csv(subcategory_ids) }),
      ...(item_category_ids && { item_category_id: csv(item_category_ids) }),
      ...(item_subcategory_ids && { item_subcategory_id: csv(item_subcategory_ids) }),
    };
    // Plain /products page without search or filter: only the products of the default selection.
    if (String(req.query.default_view || '') === '1') {
      const { getDefaultPageIds } = require('../utils/defaultProducts');
      productWhere.id = { [Op.in]: (await getDefaultPageIds(req.query.default_page)).concat(0) };
    }
    // Product Title typed on the page: the counts follow it, so a city with no match never shows
    const { buildFrontSearchCondition } = require('./productsController');
    const searchCondition = await buildFrontSearchCondition(search, keyword_ids);
    if (searchCondition) productWhere[Op.and] = [searchCondition];

    // Product count per seller city (only visible sellers, same rule as the products page)
    const counts = await Products.findAll({
      attributes: [
        [col('Users.city'), 'city_id'],
        [fn('COUNT', col('Products.product_id')), 'count'],
      ],
      include: [{
        model: Users,
        as: 'Users',
        attributes: [],
        required: true,
        where: { status: 1, is_approve: 1, is_delete: 0, city: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] } },
      }],
      where: productWhere,
      group: ['Users.city'],
      raw: true,
    });
    const pinnedIds = ids ? csv(ids).filter((id) => /^\d+$/.test(id)) : [];
    const pinnedStateIds = state_ids ? csv(state_ids).filter((id) => /^\d+$/.test(id)) : [];
    const searchText = q && String(q).trim() ? String(q).trim() : '';

    // States that have products for the same filters (only when asked: the horizontal Location row)
    const countByState = {};
    if (withStates) {
      const stateCounts = await Products.findAll({
        attributes: [
          [col('Users.state'), 'state_id'],
          [fn('COUNT', col('Products.product_id')), 'count'],
        ],
        include: [{
          model: Users,
          as: 'Users',
          attributes: [],
          required: true,
          where: { status: 1, is_approve: 1, is_delete: 0, state: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] } },
        }],
        where: productWhere,
        group: ['Users.state'],
        raw: true,
      });
      stateCounts.forEach((row) => { countByState[String(row.state_id)] = parseInt(row.count, 10); });
    }
    if (!counts.length && !Object.keys(countByState).length && !pinnedIds.length && !pinnedStateIds.length && !searchText) return res.json([]);

    const countByCity = {};
    counts.forEach((row) => { countByCity[String(row.city_id)] = parseInt(row.count, 10); });

    // Both the tabs and Search City only list cities that have products for the current filters
    // (a city without products never appears; the one already chosen in the URL is kept via `ids`).
    const withProducts = Object.keys(countByCity).filter((id) => /^\d+$/.test(id) && countByCity[id] > 0);
    const cityRows = await Cities.findAll({
      where: {
        id: { [Op.in]: [...new Set([...withProducts, ...pinnedIds])] },
        ...(searchText ? { name: { [Op.like]: `%${searchText}%` } } : {}),
      },
      include: [{ model: States, as: 'States', attributes: ['id', 'name'], required: false }],
    });

    const pinnedSet = new Set(pinnedIds);
    const toRow = (city) => {
      const row = city.toJSON();
      return {
        id: row.id,
        name: row.name,
        state_id: row.state_id,
        state_name: row.States?.name || null,
        product_count: countByCity[String(row.id)] || 0,
      };
    };
    const lowerSearch = searchText.toLowerCase();
    const startsWithSearch = (c) => (lowerSearch && c.name.toLowerCase().startsWith(lowerSearch) ? 1 : 0);
    const sorted = cityRows.map(toRow)
      .sort((a, b) => b.product_count - a.product_count
        || startsWithSearch(b) - startsWithSearch(a)
        || a.name.localeCompare(b.name));
    // Ranked by product count; a pinned city (the one in the URL) keeps its rank, and is added at the end
    // only when it is outside the top list (e.g. a city with 0 products for this category).
    const top = sorted.slice(0, limit);
    const cityResult = [...top, ...sorted.filter((c) => pinnedSet.has(String(c.id)) && !top.some((t) => t.id === c.id))]
      .map((c) => ({ ...c, type: 'city' }));
    if (!withStates) return res.json(cityResult);

    // States: every state with products (all of them in the tabs; matching ones when searching).
    // A city that has the same name as a listed state is dropped, so the same name never shows twice.
    const stateIdList = [...new Set([...Object.keys(countByState).filter((id) => /^\d+$/.test(id) && countByState[id] > 0), ...pinnedStateIds])];
    const stateRows = stateIdList.length ? await States.findAll({
      where: { id: { [Op.in]: stateIdList }, ...(searchText ? { name: { [Op.like]: `%${searchText}%` } } : {}) },
      attributes: ['id', 'name'],
    }) : [];
    const stateResult = stateRows.map((st) => ({
      id: st.id, name: st.name, state_id: st.id, state_name: null, type: 'state',
      product_count: countByState[String(st.id)] || 0,
    })).sort((a, b) => b.product_count - a.product_count || a.name.localeCompare(b.name));
    const stateNames = new Set(stateResult.map((st) => st.name.trim().toLowerCase()));
    const citiesOnly = cityResult.filter((c) => !stateNames.has(c.name.trim().toLowerCase()));
    res.json(searchText ? [...citiesOnly, ...stateResult].sort((a, b) => b.product_count - a.product_count).slice(0, limit)
      : [...citiesOnly, ...stateResult]);
  } catch (err) {
    console.error('getProductCities error:', err);
    res.status(500).json({ error: err.message });
  }
};

exports.getCitiesByState = async (req, res) => {
  try {
    const { state_id } = req.params;
    if (!state_id) {
      return res.status(400).json({ error: 'state_id is required' });
    }
    const cities = await Cities.findAll({
      where: { state_id },
      order: [['id', 'ASC']],
    });
    res.json(cities);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
exports.getPincodeDetails = async (req, res) => {
  try {
    const { pin } = req.params;
 
    if (!/^\d{6}$/.test(pin)) {
      return res.status(400).json({ error: 'Invalid pincode format' });
    }
 
    const data = await new Promise((resolve, reject) => {
      https.get(
        `https://api.postalpincode.in/pincode/${pin}`,
        { rejectUnauthorized: false },
        (response) => {
          let raw = '';
          response.on('data', (chunk) => raw += chunk);
          response.on('end', () => {
            try {
              resolve(JSON.parse(raw));
            } catch (e) {
              reject(new Error('Invalid JSON response'));
            }
          });
        }
      ).on('error', reject);
    });
 
    return res.json(data);
  } catch (err) {
    console.error('getPincodeDetails error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch pincode data' });
  }
};