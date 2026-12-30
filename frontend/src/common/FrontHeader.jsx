import { useLocation } from "react-router-dom";

import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { useSiteSettings } from "../context/SiteSettingsContext";
import API_BASE_URL, { ROOT_URL } from "../config";
import ImageWithFallback from "../admin/common/ImageWithFallback";
import "../css/home.css";

const LOGO_CACHE_KEY = "front_logo_url";

const getInitialLogoUrl = () => {
  try {
    const cachedLogo = localStorage.getItem(LOGO_CACHE_KEY);
    if (cachedLogo && cachedLogo.trim()) return cachedLogo;
  } catch (err) {
    console.error("Unable to read logo cache:", err);
  }
  return "/logo.png";
};

const FrontHeader = () => {
  const { isLoggedIn, logout, user } = useAuth();
  const navigate = useNavigate();

  const [searchType, setSearchType] = useState("product");
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const { siteSettings, loading } = useSiteSettings();
  const [logoUrl, setLogoUrl] = useState(() => getInitialLogoUrl());
  const [mobile, setMobile] = useState("+91-11-41615985");
  const [menuItems, setMenuItems] = useState([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef(null);
  // Close the suggestion list for good once a search is made (Enter, Search button or a picked suggestion).
  const closeSuggestions = () => {
    setShowDropdown(false);
    setSuggestions([]);
    setSearchFocused(false);
    searchInputRef.current?.blur();
  };
  const location = useLocation();
  const isHomePage = location.pathname === "/";
  const normalizeSearchValue = (value = "") =>
    value.toString().replace(/\s+/g, " ").trim();
  // Keep searchQuery in sync with URL ?search= param
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const displaySearch = normalizeSearchValue(
      location.state?.headerDisplaySearch ?? params.get("search") ?? ""
    );
    setSearchQuery(displaySearch);
  }, [location]);
  // The products page changes its address without telling the router: keep the header box in step.
  useEffect(() => {
    const onProductsSearch = (e) => setSearchQuery(normalizeSearchValue(e.detail || ""));
    window.addEventListener("si:products-search", onProductsSearch);
    return () => window.removeEventListener("si:products-search", onProductsSearch);
  }, []);
  /* ================= SITE SETTINGS ================= */
  useEffect(() => {
    if (!loading && siteSettings) {
      const nextLogoUrl = siteSettings.logo_file
        ? `${ROOT_URL}/${siteSettings.logo_file}`
        : "/logo.png";

      setLogoUrl(nextLogoUrl);
      try {
        localStorage.setItem(LOGO_CACHE_KEY, nextLogoUrl);
      } catch (err) {
        console.error("Unable to write logo cache:", err);
      }

      if (siteSettings.mobile) setMobile(siteSettings.mobile);
      if (Array.isArray(siteSettings.front_menu)) setMenuItems(siteSettings.front_menu);
    }
  }, [siteSettings, loading]);

  /* ================= AUTOCOMPLETE ================= */
  useEffect(() => {
    if (!searchFocused) {
      setShowDropdown(false);
      return;
    }

    if (normalizeSearchValue(searchQuery).length < 1) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const normalizedQuery = normalizeSearchValue(searchQuery);
        if (!normalizedQuery) {
          setSuggestions([]);
          setShowDropdown(false);
          return;
        }

        const userToken = localStorage.getItem("user_token");
        const visitorId = localStorage.getItem("si_vid");
        const res = await axios.post(
          `${API_BASE_URL}/front_menu/main-search?q=${encodeURIComponent(normalizedQuery)}&type=${searchType}`,
          undefined,
          { headers: {
            ...(userToken ? { Authorization: `Bearer ${userToken}` } : {}),
            ...(visitorId ? { "X-Visitor-Id": visitorId } : {}),
          } }
        );

        if (cancelled) return;

        setSuggestions(res.data || []);
        setShowDropdown(Array.isArray(res.data) && res.data.length > 0);
      } catch (err) {
        console.error(err);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, searchType, searchFocused]);

  const navigateToSuggestion = (item, options = {}) => {
    if (!item?.url) return false;

    const keywordName = normalizeSearchValue(item.name || "");
    const searchValue = normalizeSearchValue(options.searchValue ?? item.name ?? "");
    const displayValue = normalizeSearchValue(options.displayValue ?? item.name ?? "");

    if (!keywordName || !searchValue) return false;

    setSearchQuery(displayValue);
    closeSuggestions();

    const keywordParam = item.type !== "product" && Number(item.keyword_id) > 0
      ? `&keyword_id=${Number(item.keyword_id)}`
      : "";
    const url = item.url.includes("?")
      ? `${item.url}&search=${encodeURIComponent(searchValue)}${keywordParam}`
      : `${item.url}?search=${encodeURIComponent(searchValue)}${keywordParam}`;

    navigate(url, {
      state: { headerDisplaySearch: displayValue }
    });
    return true;
  };

  /* ================= SUBMIT ================= */
  const handleSubmit = (e) => {
    e.preventDefault();
    const normalizedSearch = normalizeSearchValue(searchQuery);

    if (normalizedSearch.length < 3) {
      alert("Enter Product / Service Keyword(s) at least three characters");
      return;
    }

    const path =
      searchType === "product"
        ? "/products"
        : searchType === "seller"
          ? "/company-list"
          : "/buyer-list";

    if (searchType === "product" && suggestions.length > 0) {
      const exactSuggestion = suggestions.find(
        (item) => item?.type !== 'product' && normalizeSearchValue(item?.name || "") === normalizedSearch
      );

      if (exactSuggestion && navigateToSuggestion(exactSuggestion, {
        searchValue: normalizedSearch,
        displayValue: normalizedSearch,
      })) {
        return;
      }
    }

    closeSuggestions();
    navigate(`${path}?search=${encodeURIComponent(normalizedSearch)}`, {
      state: { headerDisplaySearch: normalizedSearch }
    });
  };

  const handleLogout = (e) => {
    e.preventDefault();
    logout();
    navigate("/login");
  };

  return (
    <>
      <header className="mainHeader">
        <div className="container-xxl">
          <div className="top-bar px-xl-3 py-1 d-flex justify-content-between align-items-center">
            <div className="welcomeBox d-lg-flex d-block">
              {isLoggedIn && user ? (
                <span>
                  Welcome{" "}
                  <b className="text-orange">
                    {user.is_seller ? "Seller" : "Buyer"}
                  </b>
                  !
                </span>
              ) : (
                <span className="text-nowrap">Welcome to Source India Portal</span>
              )}
              <div className="text-center text-md-start d-none d-md-block">
                <span className="ms-xl-3 text-nowrap">Support: {mobile}</span>
              </div>
            </div>
            {!isHomePage && (
              <div className="middleBox">
                <form onSubmit={handleSubmit} className="d-flex align-items-center flex-grow-1 position-relative w-100">
                  <div className="search-bar-front d-flex w-100">
                    <select
                      className="form-select w-auto  px-3"
                      value={searchType}
                      onChange={(e) => setSearchType(e.target.value)}
                    >
                      <option value="product">Products</option>
                      <option value="seller">Seller</option>
                      <option value="buyer">Buyer</option>
                    </select>

                    <input
                      ref={searchInputRef}
                      type="text"
                      className="form-control"
                      placeholder="Enter product / service to search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}

                      onFocus={() => {
                        setSearchFocused(true);                  // â­ body dark
                        if (searchQuery.length >= 3) {
                          setShowDropdown(true);
                        }
                      }}

                      onBlur={() => {
                        setSearchFocused(false);
                        setShowDropdown(false);
                      }}
                    />

                    <button className="btn search-btn" type="submit">
                      Search
                    </button>

                    {showDropdown && suggestions.length > 0 && (
                      <ul className="search-suggestion-box list-unstyled search-suggestion-box-header">
                        {suggestions.map((item) => (
                          <li
                            key={`${item.type || 'item'}-${item.id}`}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              navigateToSuggestion(item);
                            }}
                            style={{ cursor: "pointer" }}
                            className="search-suggestion-item"
                          >
                            <div className="suggestion-row">
                              <span className="search-suggestion-icon">
                                <i className={item.type === 'product' ? 'bx bx-package' : 'bx bx-history'} />
                              </span>
                              <div className="search-suggestion-content">
                                <div className="search-suggestion-title">{item.name}</div>
                                {item.type === 'product' && (
                                  <div className="small text-muted">Product</div>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </form>
              </div>
            )}
            <div className="lastbox">
              <div className="d-flex align-items-center gap-2">
                <Link
                  to="/get-support"
                  className="thLink text-center me-2 lh-1 d-flex gap-2"
                >
                  <i className="lni lni-question-circle d-block"></i>Support
                </Link>
                {isLoggedIn && user ? (
                  <div className="dropdown">
                    <div
                      className="d-flex align-items-center dropdown-toggle"
                      id="userDropdown"
                      data-bs-toggle="dropdown"
                      aria-expanded="false"
                      role="button"
                    >
                      <div className="position-relative me-2 user-img-login ">
                        <ImageWithFallback
                          src={user.file && `${ROOT_URL}/${user.file.file}`}
                          width={50}
                          height={50}
                          showFallback={true}
                          className="user-img"
                        />
                        {/* <span className="badge bg-primary text-white position-absolute badge-sm userbadge">
                          {user.is_seller ? 'Seller' : 'Buyer'}
                        </span> */}
                      </div>
                      {/* <div className="text-start lh-sm">
                        <div className="fw-medium">{user.fname}</div>
                        <div className="fw-medium">{user.lname}</div>
                      </div> */}
                      <div className="text-start lh-sm">
                        <p className="user-name mb-0">
                          {user.fname}
                          {/* {user?.lname?.charAt(0)?.toUpperCase()} */}
                        </p>
                      </div>
                    </div>
                    <ul
                      className="dropdown-menu dropdown-menu-end mt-2"
                      aria-labelledby="userDropdown"
                    >
                      <li>
                        <Link className="dropdown-item" to="/dashboard">
                          Dashboard
                        </Link>
                      </li>
                      <li>
                        <Link
                          className="dropdown-item"
                          to="#"
                          onClick={handleLogout}
                        >
                          Logout
                        </Link>
                      </li>
                    </ul>
                  </div>
                ) : (
                  <>
                    <div className="lastboxbtns d-flex flex-sm-row flex-column gap-1">
                      <Link
                        to="/login"
                        className="btn btn-sm btnType1 text-nowrap"
                      >
                        Sign In
                      </Link>
                      <Link
                        to="/registration"
                        className="btn btn-sm btn-primary text-nowrap"
                      >
                        Join Free
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="bg-white py-0">
          <div className="container-xxl">
            <nav className="navbar navbar-expand-lg py-0">

              {/* LOGO */}
              <Link to="/" className="navbar-brand">
                <img
                  src={logoUrl}
                  alt="Site Logo"
                  height="80"
                  className="me-2"
                  style={{ width: "auto" }}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = "/logo.png";
                    try {
                      localStorage.setItem(LOGO_CACHE_KEY, "/logo.png");
                    } catch (err) {
                      console.error("Unable to reset logo cache:", err);
                    }
                  }}
                />
              </Link>

              {/* DESKTOP BUTTON */}

              <a
                href="https://elcina.com"
                target="_blank"
                rel="noreferrer"
                className="post-btn d-inline-block ms-auto me-2 order-lg-3"
              >
                ELCINA Website
              </a>

              {/* HAMBURGER */}
              <button
                className="navbar-toggler border-0 p-0 position-relative"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target="#mainNavbar"
                aria-controls="mainNavbar"
                aria-expanded="false"
                aria-label="Toggle navigation"
                style={{
                  boxShadow: "unset",
                }}
              >
                <span className="bx bx-menu fs-1"></span>
              </button>
              {/* MENU */}
              <div
                className="collapse navbar-collapse px-3 py-2 rounded-2 centerMenu"
                id="mainNavbar"
              >
                <ul className="navbar-nav mx-auto mt-0">
                  {menuItems
                    .filter(
                      (menuItem) =>
                        menuItem.is_show === 1 &&
                        menuItem.status === 1 &&
                        menuItem.type === 1
                    )
                    .map((menuItem) => {
                      const hasDropdown = menuItem.sub_menu && menuItem.sub_menu.length > 0;
                      return (
                        <li className={`nav-item ${hasDropdown ? "dropdown" : ""}`} key={menuItem.id}>
                          {hasDropdown ? (
                            <>
                              <a
                                className="nav-link dropdown-toggle"
                                href="#"
                                id={`dropdown-${menuItem.id}`}
                                role="button"
                                data-bs-toggle="dropdown"
                                aria-expanded="false"
                              >
                                {menuItem.name}
                              </a>
                              <ul
                                className="dropdown-menu"
                                aria-labelledby={`dropdown-${menuItem.id}`}
                              >
                                {menuItem.sub_menu.map((subItem) => (
                                  <li key={subItem.id}>
                                    <Link className="dropdown-item" to={subItem.link}>
                                      {subItem.name}
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </>
                          ) : (
                            <Link className="nav-link" to={menuItem.link}>
                              {menuItem.name}
                            </Link>
                          )}
                        </li>
                      );
                    })}
                </ul>
                <a className="nav-link" href="https://www.meity.gov.in/" target="_blank" rel="noreferrer">
                  <img src="/icon1.svg" className="img-fluid sourcesatya" alt="Source India" style={{ width: "150px" }} />
                </a>
              </div>


            </nav>
          </div>
        </div>
      </header >
    </>
  );
};

export default FrontHeader;
