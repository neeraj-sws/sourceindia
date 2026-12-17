import React, { useState } from "react";
import { ROOT_URL } from "../config";
import "../css/products-location.css";

const imageOf = (item) => (item.file_name ? `${ROOT_URL}/${item.file_name}` : "/default.png");
const onImageError = (e) => {
  if (!e.currentTarget.dataset.fallback) {
    e.currentTarget.dataset.fallback = "1";
    e.currentTarget.src = "/default.png";
  }
};

export const EXPLORE_CARD_LIMIT = 5;
export const RELATED_BLOCK_ID = "related-category-block";

// Parent (Item Category) search only: the first 5 Item Sub Categories as image cards.
// items = Item Sub Categories that have products, most products first.
export const ExploreByProducts = ({ items, total, onSelect }) => {
  if (!items.length) return null;
  return (
    <section className="explore-box">
      <h2>
        <span className="explore-title">
          Explore by Products{" "}
          <small className="text-muted fw-normal ms-2">
            {total > EXPLORE_CARD_LIMIT ? `(first ${EXPLORE_CARD_LIMIT} of ${total} sub categories)` : `(${total} sub ${total === 1 ? "category" : "categories"})`}
          </small>
        </span>
        {total > EXPLORE_CARD_LIMIT && (
          <a href={`#${RELATED_BLOCK_ID}`}>
            View all {total} <i className="bx bx-right-arrow-alt" />
          </a>
        )}
      </h2>
      <div className="explore-grid">
        {items.slice(0, EXPLORE_CARD_LIMIT).map((item) => (
          <a
            key={item.id}
            className="explore-card"
            href="#"
            onClick={(e) => { e.preventDefault(); onSelect(item); }}
          >
            <img src={imageOf(item)} alt={item.name} onError={onImageError} />
            <span>
              {item.name}
              <small className="d-block text-muted">{item.product_count} {Number(item.product_count) === 1 ? "Product" : "Products"}</small>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
};

// Sidebar "Related Category" - Item Sub Categories only, never the ones already shown as cards:
//  - parent search with more than 5 sub categories: the rest (6th onward)
//  - parent search with 5 or fewer: all of them (the client wants every sub category in the sidebar)
//  - sub category search: all sibling sub categories, the chosen one highlighted
const SEARCH_BOX_MIN_ITEMS = 8;

export const RelatedCategoryList = ({ parentName, parentTotal, items, selectedIds, parentActive, onSelectAll, onSelect }) => {
  const [filterText, setFilterText] = useState("");
  if (!items.length) return null;
  const needle = filterText.trim().toLowerCase();
  const showSearch = items.length > SEARCH_BOX_MIN_ITEMS;
  const visibleItems = showSearch && needle ? items.filter((item) => String(item.name || "").toLowerCase().includes(needle)) : items;
  return (
    <div className="mb-4 border pb-2 rounded-2 bg-white borderbox-aside" id={RELATED_BLOCK_ID}>
      <h3 className="fs-6 mb-2 primary-color-bg text-white p-2 rounded-top-2">
        Related Category <small className="opacity-75">(Item Sub Categories)</small>
      </h3>
      {showSearch && (
        <div className="subcat-search">
          <i className="bx bx-search" />
          <input
            type="text"
            className="form-control"
            placeholder="Search sub categories..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            aria-label="Search sub categories"
          />
        </div>
      )}
      <ul className="subcat-list">
        <li>
          <a
            className={parentActive ? "active" : ""}
            href="#"
            onClick={(e) => { e.preventDefault(); onSelectAll(); }}
          >
            <span className="all-icon"><i className="bx bx-grid-alt" /></span>
            <span className="name">All {parentName}</span>
            {parentTotal != null && <span className="num">({parentTotal})</span>}
          </a>
        </li>
        {showSearch && needle && visibleItems.length === 0 && (
          <li className="subcat-none">No sub category found</li>
        )}
        {visibleItems.map((item) => (
          <li key={item.id}>
            <a
              className={selectedIds.map(Number).includes(Number(item.id)) ? "active" : ""}
              href="#"
              onClick={(e) => { e.preventDefault(); onSelect(item); }}
            >
              <img src={imageOf(item)} alt="" onError={onImageError} />
              <span className="name">{item.name}</span>
              <span className="num">({item.product_count})</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
};
