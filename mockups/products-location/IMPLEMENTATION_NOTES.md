# Location-wise product display: HTML mockups and implementation notes

Open the files in `mockups/products-location/` in a browser (needs internet for Bootstrap from cdnjs; the
site's own CSS, logo and images are loaded from `frontend/`).

| File | What it shows | URL it stands for |
|---|---|---|
| `01-parent-category-all-india.html` | Parent category search, city = All India | `/products?icat=83` |
| `01b-parent-category-delhi.html` | Same parent category, city = Delhi | `/products?icat=83&city=delhi` |
| `02-sub-category-all-india.html` | Sub category search, All India | `/products?icat=83&isub=1343` |
| `03-sub-category-mumbai.html` | Sub category + Mumbai | `/products?icat=83&isub=1345&city=mumbai` |
| `04-parent-many-sub-categories.html` | SAMPLE parent with 8 sub categories: cards show the first 5 plus a "View all 8" link, sidebar lists all 8 | `/products?icat=900` (sample id) |

The city tabs in every page work (click one: products filter, the category chips stay, the URL text at the top
changes). That is only to show the intended behaviour; the real page does it with React state.

Sample data: sub category names are the real ones under Item Category "Harmonic Filters" (id 83) from the live DB dump.
Product titles, seller names, cities and counts are invented. Images are the site's `default.png`.

## Names

| Requirement says | Our system |
|---|---|
| Parent category (Hearing Aids) | Item Category (`item_category`) |
| Sub category (Digital Hearing Aids) | Item Sub Category (`item_subcategory`) |
| Seller location | `users.state` / `users.city` of the product's seller |

The existing `/products` URL already understands `icat` (item category), `isub` (item sub category) and `state`.
The only new parameter is `city`.

## Already in our system (reuse, no new module)

- Header, footer, search bar, sort bar, grid/list cards, Send Enquiry modal, filter chips: unchanged.
- `GET /products` (`getAllProducts`) already filters by `item_category_id`, `item_subcategory_id` and seller state
  (`user_state`), and only shows approved products from approved sellers on the website (`is_front`).
- `GET /location/cities/:state_id` and the `cities` table.
- `GET /products/item-hierarchy/:type/:id`, used today to fill the filters from one id.
- Item Sub Category images (`item_subcategory.file_id`) and the Item Category > Item Sub Category relation.

## New (HTML for each is in the mockup pages)

| # | Part | Where in the mockup | Needs |
|---|---|---|---|
| 1 | City tabs bar (All India default, scroll arrows) | `.city-bar` | Frontend component, `city` in the URL |
| 2 | City filter in the products API | (backend) | `city` param in `getAllProducts` on `Users.city`, next to `user_state` |
| 3 | City list for the tabs, with product counts for the current category | (backend) | New endpoint or extension of `/location`: cities of approved sellers that have products in the selected Item Category or Item Sub Category |
| 4 | "Explore by Products" cards, first 5 sub categories with image and product count, and a "View all n" link when there are more than 5 (parent search only) | `.explore-box` | Item Sub Categories of the Item Category, with image and product count (existing item sub category API plus count) |
| 5 | Sidebar "Sub Categories": an "All <parent>" entry (total count, selected on parent search) followed by all sub categories with images and counts, active one highlighted; the list scrolls | `.subcat-list` | Same list as #4, no limit, plus the parent total |
| 6 | Mode switch: parent search shows cards + all products; sub category search hides cards, shows siblings and only its products | page logic | Decide mode from `isub` in the URL |
| 7 | Filters stay together: changing city keeps category and the other way round | page logic | Keep one filter state; changing one value must not clear the others, reset page/scroll to 1 |
| 8 | Counts that follow the city (sidebar numbers, tab counts) | page logic | Count queries take the city into account |

## Time estimate

Rough working-day estimates for one developer, once the data points below are confirmed.

| Work | Estimate |
|---|---|
| HTML mockups (these files) | done |
| Backend: `city` filter, cities-with-counts endpoint, sub category list with image and count (#2, #3, #4, #5, #8) | 1.5 to 2 days |
| Frontend: city tabs, explore cards, sidebar list, parent/sub mode, URL sync (#1, #4 to #7) | 2 to 2.5 days |
| Testing: filter combinations, counts, empty states, mobile, infinite scroll reset | 1 day |
| **Total** | **about 4.5 to 5.5 days** |

If sellers' `city` is missing or typed inconsistently in the data, add 1 to 2 days to clean it and make the
Registration and Company Edit city field mandatory.

## Open points to confirm before building

1. **Seller city data:** how many approved sellers have `users.city` filled? (Needs a DB check; the dump is not in this session.)
2. **Tab cities:** a fixed list (Delhi, Noida, Mumbai, ...) or the top N cities by product count for the current category? The mockup assumes the second, with All India first.
3. **City in URL:** `city=delhi` (readable, matched on city name) or `city=<city id>`. The mockup uses the name.
4. **Sub category images:** a few Item Sub Categories may have no image; the cards then need the default image.
5. **Counts in the sidebar:** All India counts, or counts for the selected city. The mockup shows All India; the notes above assume city-aware counts.

## Update: "Location | Search City" box
City bar ke left me `Location [Search City]` input add kiya gaya hai (ExportersIndia jaisa). Type karne par matching cities ki suggestion list aati hai (max 8, "No city found" agar match na ho). City pick karne par:
- agar tab already hai to wahi active hota hai, nahi to nayi tab add ho jati hai (jaise Jaipur),
- category/sub-category chips same rehte hain, sirf `city=` URL param badalta hai,
- "All India" par input clear ho jata hai.
Real implementation me suggestions `/location/cities/:state_id` (ya seller-cities distinct list API) se aayenge — iska effort ~0.5 din extra.

## Update: sub-category ordering
"Explore by Products" ke pehle 5 cards aur sidebar list dono ek hi order me: **jin sub-categories me products zyada hain wo pehle** (barabari par naam A-Z). Real API me ye `ORDER BY product_count DESC, name ASC` hoga (count already sidebar ke liye nikalna hai, extra query nahi).

## Update: sidebar "Related Category" ab Explore cards se alag
Explore by Products me pehli 5 sub-categories (parent search). Sidebar ka **Related Category** block me wo items nahi aate jo cards me aa chuke hain:
- Parent search, 5 se zyada sub-categories: sidebar me **baaki (6th se aage)** + upar "All <Parent>".
- Parent search, 5 ya kam item sub-categories (sab cards me aa gayi): sidebar me saari item sub-categories (requirement ke hisaab se), "All <Parent>" ke saath.
- Sub-category search (cards nahi): sidebar me saari sibling sub-categories, active highlighted.

Note: dono jagah (cards + sidebar) sirf **Item Sub Category** (`item_subcategory`) aati hai, koi aur level (sibling item category) nahi.

## Real implementation (branch `khushboo-location-products-17-12-2026`)
Backend: `GET /products?user_city=` (getAllProducts), `GET /location/product-cities` (city tabs + Search City, `ids`/`q`/`limit`), `GET /item_sub_category/with-counts` (Item Sub Categories + counts, most products first), start-up indexes (`utils/locationIndexes.js`).
Frontend: `components/ProductsCityBar.jsx`, `components/ProductsExploreSubCategories.jsx` (Explore cards + Related Category), `css/products-location.css`, wired in `pages/ProductsList.jsx` (`city` URL param, `selectedCities` state).
