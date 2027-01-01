const { Op, fn, col, literal } = require('sequelize');
const fs = require('fs');
const path = require('path');
const validator = require('validator');
const ItemSubCategory = require('../models/ItemSubCategory');
const ItemCategory = require('../models/ItemCategory');
const Categories = require('../models/Categories');
const SubCategories = require('../models/SubCategories');
const Products = require('../models/Products');
const Users = require('../models/Users');
const BuyerSourcingInterests = require('../models/BuyerSourcingInterests');
const UploadImage = require('../models/UploadImage');
const getMulterUpload = require('../utils/upload');
const { findCategoryNameConflict, logCategoryConflict, categoryLevelModels, findRestoreNameConflict } = require('../utils/categoryNameConflictHelper');
const { categoryListFilters } = require('../utils/categoryListFilter');
const {
  syncMainProductKeyword,
  deleteMainProductKeywords,
} = require('../utils/mainProductKeywordSync');

exports.createItemSubCategory = async (req, res) => {
  const upload = getMulterUpload('item_sub_category');
  upload.single('file')(req, res, async (err) => {
    if (err) return res.status(500).json({ error: err.message });
    try {
      const { name, category_id, subcategory_id, item_category_id, status } = req.body;
      /*if (!name || !category_id || !subcategory_id || !item_category_id || status === undefined) {
        return res.status(400).json({ message: 'All fields (name, category_id, subcategory_id, item_category_id, status) are required' });
      }*/
      const uploadImage = await UploadImage.create({
        file: `upload/item_sub_category/${req.file.filename}`,
      });
      const nameConflict = await findCategoryNameConflict(name, [
        { model: Categories, module: 'Category' },
        { model: SubCategories, module: 'Sub Category' },
        { model: ItemCategory, module: 'Item Category' },
        { model: ItemSubCategory, module: 'Item Sub Category' },
      ]);
      if (nameConflict) {
        await logCategoryConflict({
          sourceModule: 'Item Sub Category',
          conflictModule: nameConflict.conflictModule,
          conflictFlow: nameConflict.conflictFlow,
          conflictName: name,
        });
        await uploadImage.destroy();
        return res.status(400).json({
          error: 'Item Sub Category name already exists. Please check logs.',
        });
      }
      const itemSubCategory = await ItemSubCategory.create({
        name, category_id, subcategory_id, item_category_id, status, file_id: uploadImage.id,
      });
      const productKeyword = await syncMainProductKeyword(itemSubCategory);
      const category = await Categories.findByPk(category_id, {
        attributes: ['id', 'name'],
      });
      const subCategory = await SubCategories.findByPk(subcategory_id, {
        attributes: ['id', 'name'],
      });
      const itemCategory = await ItemCategory.findByPk(item_category_id, {
        attributes: ['id', 'name'],
      });
      const itemSubCategoryWithNames = {
        ...itemSubCategory.toJSON(),
        category_name: category ? category.name : '',
        subcategory_name: subCategory ? subCategory.name : '',
        itemcategory_name: itemCategory ? itemCategory.name : ''
      };
      res.status(201).json({
        message: 'Item Sub Category and Product Keyword created',
        itemSubCategory: itemSubCategoryWithNames,
        productKeyword,
      });
    } catch (err) {
      console.error(err);
      // ✅ Handle unique constraint violation
      if (err.name === 'SequelizeUniqueConstraintError' || err.errors?.[0]?.validatorKey === 'not_unique') {
        return res.status(400).json({
          error: 'Item Sub Category name already exists. Please check logs.'
        });
      }
      res.status(500).json({ error: err.message });
    }
  });
};

exports.getAllItemSubCategory = async (req, res) => {
    try {
    const where = { is_delete: req.query.getDeleted === 'true' ? 1 : 0 };

    // Exclude item subcategories that are linked to products
    if (req.query.excludeItemSubCategories === 'true') {
      where.id = {
        [Op.notIn]: literal(`(
          SELECT DISTINCT item_subcategory_id
          FROM products
          WHERE item_subcategory_id IS NOT NULL
        )`)
      };
    }

    const itemSubCategories = await ItemSubCategory.findAll({
      where,
      order: [['id', 'ASC']],
      include: [
        {
          model: Categories,
          as: 'Categories',
          attributes: ['id', 'name'],
        },
        {
          model: SubCategories,
          as: 'SubCategories',
          attributes: ['id', 'name'],
        },
        {
          model: ItemCategory,
          as: 'ItemCategory',
          attributes: ['id', 'name'],
        },
        {
          model: UploadImage,
          attributes: ['id', 'file'],  
        },
      ],
    });

    // Flatten nested relations and map status
    const modifiedItemSubCategories = itemSubCategories.map(sub => {
      const data = sub.toJSON();
      return {
        ...data,
        getStatus: data.status === 1 ? 'Active' : 'Inactive',
        category_name: data.Categories?.name || null,
        subcategory_name: data.SubCategories?.name || null,
        itemcategory_name: data.ItemCategory?.name || null,
        Categories: undefined,
        SubCategories: undefined,
        ItemCategory: undefined,
        file_name: data.UploadImage?.file || null,
      };
    });

    // Bulk-fetch product counts for all item subcategories
    const iscIds = modifiedItemSubCategories.map(s => s.id).filter(Boolean);
    if (iscIds.length > 0) {
      const counts = await Products.findAll({
        attributes: ['item_subcategory_id', [fn('COUNT', col('product_id')), 'count']],
        where: { item_subcategory_id: { [Op.in]: iscIds }, is_delete: 0, status: 1 },
        group: ['item_subcategory_id'],
        raw: true,
      });
      const countMap = {};
      counts.forEach(c => { countMap[c.item_subcategory_id] = parseInt(c.count); });
      modifiedItemSubCategories.forEach(s => { s.product_count = countMap[s.id] || 0; });
    } else {
      modifiedItemSubCategories.forEach(s => { s.product_count = 0; });
    }

    res.json(modifiedItemSubCategories);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getItemSubCategoryById = async (req, res) => {
  try {
    const itemSubCategory = await ItemSubCategory.findByPk(req.params.id, {
      include: [{
        model: UploadImage,
        attributes: ['file'],
      }],
    });
    if (!itemSubCategory) return res.status(404).json({ message: 'Item Sub Category not found' });
    const response = {
      ...itemSubCategory.toJSON(),
      file_name: itemSubCategory.UploadImage ? itemSubCategory.UploadImage.file : null,
    };
    res.json(response);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateItemSubCategory = async (req, res) => {
  const upload = getMulterUpload('item_sub_category');
  upload.single('file')(req, res, async (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    try {
      const { name, category_id, subcategory_id, item_category_id, status } = req.body;
      const itemSubCategory = await ItemSubCategory.findByPk(req.params.id);
      if (!itemSubCategory) return res.status(404).json({ message: 'Item Sub Category not found' });
      const uploadDir = path.resolve('upload/item_sub_category');
      if (!fs.existsSync(uploadDir)) {
        console.log("Directory does not exist, creating:", uploadDir);
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      const file_id = itemSubCategory.file_id;
      if (req.file) {
        if (file_id) {
          const existingImage = await UploadImage.findByPk(file_id);
          if (existingImage) {
            const oldImagePath = path.resolve(existingImage.file);
            if (fs.existsSync(oldImagePath)) {
              fs.unlinkSync(oldImagePath);
            }
            existingImage.file = `upload/item_sub_category/${req.file.filename}`;
            existingImage.updated_at = new Date();
            await existingImage.save();
          } else {
            const newImage = await UploadImage.create({
              file: `upload/item_sub_category/${req.file.filename}`,
            });
            itemSubCategory.file_id = newImage.id;
          }
        } else {
          const newImage = await UploadImage.create({
            file: `upload/item_sub_category/${req.file.filename}`,
          });
          itemSubCategory.file_id = newImage.id;
        }
      }
      itemSubCategory.name = name;
      itemSubCategory.category_id = category_id;
      itemSubCategory.subcategory_id = subcategory_id;
      itemSubCategory.item_category_id = item_category_id;
      itemSubCategory.status = status;
      itemSubCategory.updated_at = new Date();
      const nameConflict = await findCategoryNameConflict(name, [
        { model: Categories, module: 'Category' },
        { model: SubCategories, module: 'Sub Category' },
        { model: ItemCategory, module: 'Item Category' },
        { model: ItemSubCategory, module: 'Item Sub Category' },
      ], itemSubCategory.id);
      if (nameConflict) {
        await logCategoryConflict({
          sourceModule: 'Item Sub Category',
          conflictModule: nameConflict.conflictModule,
          conflictFlow: nameConflict.conflictFlow,
          conflictName: name,
        });
        return res.status(400).json({
          error: 'Item Sub Category name already exists. Please check logs.',
        });
      }
      await itemSubCategory.save();
      await syncMainProductKeyword(itemSubCategory);

      res.json({ message: 'Item Sub Category updated', itemSubCategory });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
};

exports.deleteItemSubCategory = async (req, res) => {
  try {
    const itemSubCategory = await ItemSubCategory.findByPk(req.params.id);
    if (!itemSubCategory) return res.status(404).json({ message: 'Item Sub Category not found' });
    const productUsageCount = await Products.count({
      where: { item_subcategory_id: itemSubCategory.id },
    });
    if (productUsageCount > 0) {
      return res.status(409).json({
        message: `Item Sub Category cannot be deleted because it is used in ${productUsageCount} product(s).`,
      });
    }
    await deleteMainProductKeywords(itemSubCategory.id);
    if (itemSubCategory.file_id && itemSubCategory.file_id !== 0) {
      const uploadImage = await UploadImage.findByPk(itemSubCategory.file_id);
      if (uploadImage) {
        const oldImagePath = path.resolve(uploadImage.file);
        if (fs.existsSync(oldImagePath)) {
          fs.unlinkSync(oldImagePath);
        }
        await uploadImage.destroy();
      }
    }
    await itemSubCategory.destroy();
    res.json({ message: 'Item Sub Category deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.deleteSelectedItemSubCategory = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Please provide an array of IDs to delete.' });
    }

    const parsedIds = ids.map(id => parseInt(id, 10));

    // Find all subcategories
    const itemSubCategories = await ItemSubCategory.findAll({
      where: {
        id: { [Op.in]: parsedIds },
        is_delete: 0,
      },
    });

    if (itemSubCategories.length === 0) {
      return res.status(404).json({ message: 'No Item Sub Category found with the given IDs.' });
    }

    const productUsageCount = await Products.count({
      where: { item_subcategory_id: { [Op.in]: parsedIds } },
    });
    if (productUsageCount > 0) {
      return res.status(409).json({
        message: `Selected Item Sub Category cannot be deleted because one or more are used in ${productUsageCount} product(s).`,
      });
    }

    await ItemSubCategory.update(
      { is_delete: 1 },
      { where: { id: { [Op.in]: parsedIds } } }
    );
    await deleteMainProductKeywords(parsedIds);

    res.json({ message: `${itemSubCategories.length} Item Sub Category(s) deleted successfully.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.updateItemSubCategoryStatus = async (req, res) => {
  try {
    const { status } = req.body;

    if (status !== 0 && status !== 1) {
      return res.status(400).json({ message: 'Invalid status. Use 1 (Active) or 0 (Deactive).' });
    }

    const itemSubCategory = await ItemSubCategory.findByPk(req.params.id);
    if (!itemSubCategory) return res.status(404).json({ message: 'Item Sub Category not found' });

    itemSubCategory.status = status;
    await itemSubCategory.save();
    await syncMainProductKeyword(itemSubCategory);

    res.json({ message: 'Status updated', itemSubCategory });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getItemSubCategoriesByCategorySubCategoryItemCategory = async (req, res) => {
  try {
    const { category_id, subcategory_id, item_category_id } = req.params;
    if (!category_id || !subcategory_id || !item_category_id) {
      return res.status(400).json({
        error: 'Both category_id, subcategory_id, item_category_id are required.',
      });
    }
    const itemSubCategory = await ItemSubCategory.findAll({
      where: { category_id, subcategory_id, item_category_id, status: 1, is_delete: 0 },
      include: [
        {
          model: Categories, as: 'Categories', attributes: ['id', 'name'], where: {
            status: 1, is_delete: 0,
          }
        },
        {
          model: SubCategories, as: 'SubCategories', attributes: ['id', 'name'], where: {
            status: 1, is_delete: 0,
          }
        },
        {
          model: ItemCategory, as: 'ItemCategory', attributes: ['id', 'name'], where: {
            status: 1, is_delete: 0,
          }
        },
      ],
      order: [['id', 'ASC']],
    });
    if (itemSubCategory.length === 0) {
      return res.status(404).json({ message: 'No item sub categories found for the given category, subcategory, itemcategory.' });
    }
    res.json(itemSubCategory);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getItemSubCategoriesByCategorySubCategoryItemCategoryAll = async (req, res) => {
  try {
    const { category_id, subcategory_id, item_category_id } = req.params;
    if (!category_id || !subcategory_id || !item_category_id) {
      return res.status(400).json({
        error: 'Both category_id, subcategory_id, item_category_id are required.',
      });
    }
    const itemSubCategory = await ItemSubCategory.findAll({
      where: { category_id, subcategory_id, item_category_id, is_delete: 0 },
      include: [
        { model: Categories, as: 'Categories', attributes: ['id', 'name'] },
        { model: SubCategories, as: 'SubCategories', attributes: ['id', 'name'] },
        { model: ItemCategory, as: 'ItemCategory', attributes: ['id', 'name'] },
      ],
      order: [['id', 'ASC']],
    });
    if (itemSubCategory.length === 0) {
      return res.status(404).json({ message: 'No item sub categories found for the given category, subcategory, itemcategory.' });
    }
    res.json(itemSubCategory);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getItemSubCategoriesBySelectedCategorySubCategoryItemCategory = async (req, res) => {
  try {
    const { categories, subcategories, itemCategories } = req.body;

    // Validate input arrays
    if (
      !categories || !Array.isArray(categories) || categories.length === 0 ||
      !subcategories || !Array.isArray(subcategories) || subcategories.length === 0 ||
      !itemCategories || !Array.isArray(itemCategories) || itemCategories.length === 0
    ) {
      return res.status(400).json({
        error: 'categories[], subcategories[], and itemCategories[] arrays are required and cannot be empty.'
      });
    }

    // 🟢 Fetch matching item subcategories
    const itemSubCategories = await ItemSubCategory.findAll({
      where: {
        category_id: { [Op.in]: categories },
        subcategory_id: { [Op.in]: subcategories },
        item_category_id: { [Op.in]: itemCategories },
        status: 1
      },
      include: [
        { model: Categories, as: 'Categories', attributes: ['id', 'name'] },
        { model: SubCategories, as: 'SubCategories', attributes: ['id', 'name'] },
        { model: ItemCategory, as: 'ItemCategory', attributes: ['id', 'name'] },
        { model: UploadImage, attributes: ['file'] },
      ],
      order: [['id', 'ASC']],
    });

    // 🟢 Product count for each Item SubCategory
    const productCounts = await Products.findAll({
      attributes: ['item_subcategory_id', [fn('COUNT', col('product_id')), 'count']],
      where: {
        is_delete: 0,
        is_approve: 1,
        status: 1,
        category: { [Op.in]: categories },
        sub_category: { [Op.in]: subcategories },
        item_category_id: { [Op.in]: itemCategories },
      },
      include: [{
        model: Users,
        as: 'Users',
        attributes: [],
        required: true,
        where: { status: 1, is_approve: 1, is_delete: 0 },
      }],
      group: ['item_subcategory_id'],
      raw: true,
    });

    const productCountMap = {};
    productCounts.forEach(item => {
      productCountMap[item.item_subcategory_id] = parseInt(item.count);
    });

    // 🟢 Final response (no company count)
    const modifiedItemSubCategories = itemSubCategories.map(sub => {
      const data = sub.toJSON();
      return {
        ...data,
        getStatus: data.status === 1 ? 'Active' : 'Inactive',
        category_name: data.Categories?.name || null,
        subcategory_name: data.SubCategories?.name || null,
        item_category_name: data.ItemCategory?.name || null,
        file_name: data.UploadImage?.file || null,
        product_count: productCountMap[data.id] || 0,
        UploadImage: undefined,
      };
    });

    if (modifiedItemSubCategories.length === 0) {
      return res.status(404).json({
        message: 'No item subcategories found for the given categories, subcategories, and item categories.'
      });
    }

    res.json(modifiedItemSubCategories);

  } catch (err) {
    console.error('getItemSubCategoriesBySelectedCategorySubCategoryItemCategory error:', err);
    res.status(500).json({ error: err.message });
  }
};

exports.getAllItemSubCategoryServerSide = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = '',
      sortBy = 'id',
      sort = 'DESC',
    } = req.query;
    const validColumns = ['id', 'name', 'category_id', 'subcategory_id', 'category_name', 'subcategory_name', 'itemcategory_name', 'created_at', 'updated_at'];
    const sortDirection = sort === 'DESC' || sort === 'ASC' ? sort : 'ASC';
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const limitValue = parseInt(limit);
    let order = [];
    if (sortBy === 'category_name') {
      order = [[{ model: Categories, as: 'Categories' }, 'name', sortDirection]];
    } else if (sortBy === 'subcategory_name') {
      order = [[{ model: SubCategories, as: 'SubCategories' }, 'name', sortDirection]];
    } else if (sortBy === 'itemcategory_name') {
      order = [[{ model: ItemCategory, as: 'ItemCategory' }, 'name', sortDirection]];
    } else if (validColumns.includes(sortBy)) {
      order = [[sortBy, sortDirection]];
    } else {
      order = [['id', 'DESC']];
    }
    const where = { is_delete: req.query.getDeleted === 'true' ? 1 : 0 };
    if (req.query.excludeItemSubCategories === 'true') {
      where.id = {
        [Op.notIn]: literal(`(
          SELECT DISTINCT item_subcategory_id
          FROM products
          WHERE item_subcategory_id IS NOT NULL
        )`)
      };
    }
    // List filters (Filter panel of the admin list); the total above the list stays unfiltered.
    const searchWhere = { ...where, ...categoryListFilters(req.query, { category_id: 'category_id', subcategory_id: 'subcategory_id', item_category_id: 'item_category_id', status: 'status' }) };
    if (search) {
      searchWhere[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        /*{ '$Categories.name$': { [Op.like]: `%${search}%` } },
        { '$SubCategories.name$': { [Op.like]: `%${search}%` } },*/
        { '$ItemCategory.name$': { [Op.like]: `%${search}%` } },
      ];
    }
    const totalRecords = await ItemSubCategory.count({ where });
    const { count: filteredRecords, rows } = await ItemSubCategory.findAndCountAll({
      where: searchWhere,
      order,
      limit: limitValue,
      offset,
      include: [
        { model: Categories, attributes: ['name'], as: 'Categories' },
        { model: SubCategories, attributes: ['name'], as: 'SubCategories' },
        { model: ItemCategory, attributes: ['name'], as: 'ItemCategory' },
        { model: UploadImage, attributes: ['file'] },
      ],
    });
    const mappedRows = rows.map(row => ({
      id: row.id,
      name: row.name,
      status: row.status,
      category_id: row.category_id,
      subcategory_id: row.subcategory_id,
      category_name: row.Categories ? row.Categories.name : null,
      subcategory_name: row.SubCategories ? row.SubCategories.name : null,
      itemcategory_name: row.ItemCategory ? row.ItemCategory.name : null,
      file_id: row.file_id,
      file_name: row.UploadImage ? row.UploadImage.file : null,
      is_delete: row.is_delete,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
    res.json({
      data: mappedRows,
      totalRecords,
      filteredRecords,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getItemSubCategoryCount = async (req, res) => {
  try {
    const total = await ItemSubCategory.count({ where: { is_delete: 0 } });
    res.json({ total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getItemSubCategoryBarGraph = async (req, res) => {
  try {
    const subCategories = await ItemSubCategory.findAll({
      attributes: ['id', 'name'],
      where: { status: 1, is_delete: 0 },
      order: [['id', 'ASC']],
      raw: true,
    });

    const counts = await Products.findAll({
      attributes: [
        'item_subcategory_id',
        'is_approve',
        [fn('COUNT', col('product_id')), 'count'],
      ],
      where: { is_delete: 0 },
      group: ['item_subcategory_id', 'is_approve'],
      raw: true,
    });

    const approvedMap = {};
    const unapprovedMap = {};

    counts.forEach(r => {
      if (r.is_approve === 1) approvedMap[r.item_subcategory_id] = Number(r.count);
      else unapprovedMap[r.item_subcategory_id] = Number(r.count);
    });

    res.json({
      labels: subCategories.map(s => s.name),
      datasets: [
        {
          label: 'Approved',
          backgroundColor: '#4CAF50',
          data: subCategories.map(s => approvedMap[s.id] || 0),
        },
        {
          label: 'Unapproved',
          backgroundColor: '#FF5722',
          data: subCategories.map(s => unapprovedMap[s.id] || 0),
        },
      ],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getBuyerSourcingInterestsBarGraph = async (req, res) => {
  try {
    const itemSubCategory = await ItemSubCategory.findAll({
      attributes: ['id', 'name'],
      where: { status: 1, is_delete: 0 },
      order: [['id', 'ASC']],
      raw: true,
    });

    // count DISTINCT users per category
    const counts = await BuyerSourcingInterests.findAll({
      attributes: [
        'item_subcategory_id',
        [fn('COUNT', literal('DISTINCT user_id')), 'count'],
      ],
      group: ['item_subcategory_id'],
      raw: true,
    });

    const countMap = {};
    counts.forEach(c => {
      countMap[c.item_subcategory_id] = Number(c.count);
    });

    res.json({
      labels: itemSubCategory.map(c => c.name),
      datasets: [
        {
          label: 'Sourcing Interests',
          data: itemSubCategory.map(c => countMap[c.id] || 0),
          backgroundColor: '#0d6efd',
        },
      ],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.updateItemSubCategoryDeleteStatus = async (req, res) => {
  try {
    const { is_delete } = req.body;
    if (is_delete !== 0 && is_delete !== 1) {
      return res.status(400).json({ message: 'Invalid delete status. Use 1 (Deleted) or 0 (Restored).' });
    }
    const itemSubCategory = await ItemSubCategory.findByPk(req.params.id);
    if (!itemSubCategory) return res.status(404).json({ message: 'Item Sub Category not found' });
    if (is_delete === 1) {
      const productUsageCount = await Products.count({
        where: { item_subcategory_id: itemSubCategory.id },
      });
      if (productUsageCount > 0) {
        return res.status(409).json({
          message: `Item Sub Category cannot be deleted because it is used in ${productUsageCount} product(s).`,
        });
      }
    }
    if (is_delete === 0) {
      const restoreConflict = await findRestoreNameConflict(itemSubCategory, categoryLevelModels());
      if (restoreConflict) return res.status(409).json({ message: restoreConflict, error: restoreConflict });
    }
    itemSubCategory.is_delete = is_delete;
    await itemSubCategory.save();
    if (is_delete === 1) {
      await deleteMainProductKeywords(itemSubCategory.id);
    } else {
      await syncMainProductKeyword(itemSubCategory);
    }
    res.json({ message: 'Item Sub Category delete status updated', itemSubCategory });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Item Sub Categories of one Item Category with the number of approved products in each
// (optionally only sellers of the given city). Most products first, then A-Z.
// Used by the /products page: "Explore by Products" cards (first 5) and the sidebar "Related Category" list (rest).
//   GET /item_sub_category/with-counts?item_category_id=83[&user_city=12,15]
exports.getItemSubCategoriesWithCounts = async (req, res) => {
  try {
    const csv = (v) => String(v).split(',').map((x) => x.trim()).filter((x) => /^\d+$/.test(x));
    // item_category_id: one id or a comma separated list (parent search on several Item Categories)
    const itemCategoryIds = req.query.item_category_id ? csv(req.query.item_category_id).map(Number).filter((n) => n > 0) : [];
    const oneCategory = itemCategoryIds.length > 0;
    const cityIds = req.query.user_city
      ? String(req.query.user_city).split(',').map((v) => v.trim()).filter(Boolean)
      : [];
    const stateIds = req.query.user_state
      ? String(req.query.user_state).split(',').map((v) => v.trim()).filter(Boolean)
      : [];
    // Without item_category_id (plain /products page): every Item Sub Category that has approved products,
    // optionally narrowed by category_ids / subcategory_ids.
    const productWhere = { status: 1, is_approve: 1, is_delete: 0 };
    if (oneCategory) productWhere.item_category_id = { [Op.in]: itemCategoryIds };
    if (!oneCategory && req.query.category_ids && csv(req.query.category_ids).length) {
      productWhere.category = { [Op.in]: csv(req.query.category_ids) };
    }
    if (!oneCategory && req.query.subcategory_ids && csv(req.query.subcategory_ids).length) {
      productWhere.sub_category = { [Op.in]: csv(req.query.subcategory_ids) };
    }

    // Plain /products page without search or filter: only the products of the default selection.
    if (String(req.query.default_view || '') === '1') {
      const { getDefaultPageIds } = require('../utils/defaultProducts');
      productWhere.id = { [Op.in]: (await getDefaultPageIds(req.query.default_page)).concat(0) };
    }

    const counts = await Products.findAll({
      attributes: [
        'item_subcategory_id',
        [fn('COUNT', col('Products.product_id')), 'count'],
      ],
      include: [{
        model: Users,
        as: 'Users',
        attributes: [],
        required: true,
        where: {
          status: 1,
          is_approve: 1,
          is_delete: 0,
          ...(cityIds.length ? { city: { [Op.in]: cityIds } } : {}),
          ...(stateIds.length ? { state: { [Op.in]: stateIds } } : {}),
        },
      }],
      where: productWhere,
      group: ['Products.item_subcategory_id'],
      raw: true,
    });
    const countBySub = {};
    counts.forEach((row) => { countBySub[row.item_subcategory_id] = parseInt(row.count, 10); });

    const subWhere = { status: 1, is_delete: 0 };
    if (oneCategory) subWhere.item_category_id = { [Op.in]: itemCategoryIds };
    else subWhere.id = { [Op.in]: Object.keys(countBySub).map(Number).filter((id) => id > 0) };

    const itemSubCategories = await ItemSubCategory.findAll({
      where: subWhere,
      attributes: ['id', 'name', 'slug', 'item_category_id', 'category_id', 'subcategory_id'],
      include: [{ model: UploadImage, attributes: ['id', 'file'], required: false }],
    });

    const result = itemSubCategories
      .map((sub) => {
        const data = sub.toJSON();
        return {
          id: data.id,
          name: data.name,
          slug: data.slug,
          item_category_id: data.item_category_id,
          category_id: data.category_id,
          subcategory_id: data.subcategory_id,
          file_name: data.UploadImage?.file || null,
          product_count: countBySub[data.id] || 0,
        };
      })
      .sort((a, b) => b.product_count - a.product_count || a.name.localeCompare(b.name));

    res.json(result);
  } catch (err) {
    console.error('getItemSubCategoriesWithCounts error:', err);
    res.status(500).json({ error: err.message });
  }
};
