import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import API_BASE_URL from "../config";
import "../css/products-location.css";

const TAB_LIMIT = 12;
const SUGGEST_LIMIT = 8;

// "Location [Search City]" + city tabs for the /products page.
// Only cities that have approved sellers' products are listed (GET /location/product-cities), with the
// counts following the category the visitor is on. The selected city is kept when the category changes
// and the category is kept when the city changes: this component only reports the city.
//
// props:
//   selectedCityId  - id of the chosen city, or null for "All India"
//   filters         - { category, subCategory, itemCategory, itemSubCategory } arrays of selected ids
//   onSelect(city)  - city = { id, name } or null (All India)
//   onCityLoaded(city) - called with { id, name } when the name of the chosen city is known (e.g. from the URL)
const ProductsCityBar = ({ selectedCityId, selectedStateId, filters, onSelect, onCityLoaded }) => {
  const [tabs, setTabs] = useState([]);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const tabsRef = useRef(null);
  const boxRef = useRef(null);

  const filterParams = () => {
    const params = {};
    if (filters?.category?.length) params.category_ids = filters.category.join(",");
    if (filters?.subCategory?.length) params.subcategory_ids = filters.subCategory.join(",");
    if (filters?.itemCategory?.length) params.item_category_ids = filters.itemCategory.join(",");
    if (filters?.itemSubCategory?.length) params.item_subcategory_ids = filters.itemSubCategory.join(",");
    if (filters?.search) params.search = filters.search;
    if (filters?.keywordIds?.length) params.keyword_ids = filters.keywordIds.join(",");
    if (filters?.defaultView) { params.default_view = 1; if (filters.defaultPage) params.default_page = filters.defaultPage; }
    return params;
  };
  const filterKey = JSON.stringify(filterParams());

  // City removed elsewhere (filter chip, Clear All): empty the Search City box too
  useEffect(() => {
    if (!selectedCityId && !selectedStateId) setQuery("");
  }, [selectedCityId, selectedStateId]);

  // City tabs (top cities for the current category) - always includes the chosen city
  useEffect(() => {
    let cancelled = false;
    const params = { ...JSON.parse(filterKey), limit: TAB_LIMIT, include_states: 1 };
    if (selectedCityId) params.ids = String(selectedCityId);
    if (selectedStateId) params.state_ids = String(selectedStateId);
    axios
      .get(`${API_BASE_URL}/location/product-cities`, { params })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setTabs(list);
        const chosen = selectedCityId && list.find((c) => c.type !== "state" && String(c.id) === String(selectedCityId));
        if (chosen && onCityLoaded) onCityLoaded({ id: chosen.id, name: chosen.name });
      })
      .catch(() => { if (!cancelled) setTabs([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, selectedCityId, selectedStateId]);

  // Keep the chosen city's tab in view when the tab list is wider than the bar
  useEffect(() => {
    const box = tabsRef.current;
    const active = box && box.querySelector("button.active");
    if (box && active) {
      const left = active.parentElement.offsetLeft;
      const right = left + active.parentElement.offsetWidth;
      if (left < box.scrollLeft || right > box.scrollLeft + box.clientWidth) {
        box.scrollTo({ left: Math.max(left - 60, 0), behavior: "smooth" });
      }
    }
  }, [tabs, selectedCityId, selectedStateId]);

  // Search City suggestions
  useEffect(() => {
    const text = query.trim();
    if (!open || text.length < 1) { setSuggestions([]); return undefined; }
    let cancelled = false;
    const timer = setTimeout(() => {
      axios
        .get(`${API_BASE_URL}/location/product-cities`, {
          params: { ...JSON.parse(filterKey), q: text, limit: SUGGEST_LIMIT, include_states: 1 },
        })
        .then((res) => { if (!cancelled) { setSuggestions(Array.isArray(res.data) ? res.data : []); setHighlight(-1); } })
        .catch(() => { if (!cancelled) setSuggestions([]); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, open, filterKey]);

  // close the suggestion list when clicking outside
  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (city) => {
    setQuery(city ? city.name : "");
    setOpen(false);
    onSelect(city ? { id: city.id, name: city.name, type: city.type === "state" ? "state" : "city" } : null);
  };

  const scrollTabs = (dir) => {
    if (tabsRef.current) tabsRef.current.scrollBy({ left: dir * 220, behavior: "smooth" });
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") { setOpen(false); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => Math.min(h + 1, suggestions.length - 1)); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); return; }
    if (e.key === "Enter") {
      e.preventDefault();
      const target = suggestions[highlight >= 0 ? highlight : 0];
      if (target) pick(target);
    }
  };

  const noCity = !selectedCityId && !selectedStateId;
  const isActive = (item) => (item.type === "state"
    ? String(item.id) === String(selectedStateId)
    : String(item.id) === String(selectedCityId));
  const text = query.trim();

  return (
    <div className="city-bar" id="products-location-bar">
      <div className="city-label"><i className="bx bx-map" /> Location</div>
      <div className="city-search" ref={boxRef}>
        <input
          type="text"
          className="form-control"
          placeholder="Search City"
          value={query}
          autoComplete="off"
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <i className="bx bx-search" />
        {open && text.length > 0 && (
          <ul className="city-suggest">
            {suggestions.length === 0 ? (
              <li className="none">No city with products found</li>
            ) : (
              suggestions.map((city, i) => (
                <li
                  key={`${city.type}-${city.id}`}
                  className={i === highlight ? "hl" : ""}
                  onMouseDown={(e) => { e.preventDefault(); pick(city); }}
                >
                  {city.name}
                  {city.type === "state" ? <small className="text-muted"> (State)</small> : null}
                  {city.state_name && city.state_name !== city.name ? <small className="text-muted">, {city.state_name}</small> : null}
                  <small className="text-muted"> ({city.product_count})</small>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      <div className="city-scroller">
        <button type="button" className="city-arrow me-2" aria-label="Previous cities" onClick={() => scrollTabs(-1)}>
          <i className="bx bx-chevron-left" />
        </button>
        <ul className="city-tabs" ref={tabsRef}>
          <li>
            <button type="button" className={noCity ? "active" : ""} onClick={() => pick(null)}>All India</button>
          </li>
          {tabs.map((city) => (
            <li key={`${city.type}-${city.id}`}>
              <button
                type="button"
                className={`${isActive(city) ? "active" : ""} ${city.type === "state" ? "is-state" : ""}`.trim()}
                title={city.type === "state" ? `${city.name} (State) - ${city.product_count} products` : `${city.name} - ${city.product_count} products`}
                onClick={() => pick(city)}
              >
                {city.name}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="city-arrow ms-2" aria-label="Next cities" onClick={() => scrollTabs(1)}>
          <i className="bx bx-chevron-right" />
        </button>
      </div>
    </div>
  );
};

export default ProductsCityBar;
