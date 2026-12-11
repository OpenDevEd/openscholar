import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AiIcon,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  History,
  Library,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  Star,
  Folder,
  List,
  LayoutGrid,
  Plus,
  ArrowUpDown,
  X,
  ChevronRight,
} from "@/components/icons";
import { detectSearchMode } from "@/lib/search/detect-mode";
import { home as copy } from "@/messages/en-US.json";
import { Cover, Thumbnail } from "./art";

// Sample bibliography for trying the design offline. No search, model or save calls.
const papers = [
  [
    0,
    "Urban trees and the uneven geography of summer heat",
    "Nadia Idrissi & Luca Ferri",
    "Urban Climate",
    2025,
    "We compare summer temperatures along shaded and exposed streets in six Mediterranean cities. Canopy cover varies sharply between neighbouring districts, especially along routes to schools and public transport.",
  ],
  [
    0,
    "How green spaces cool cities during heatwaves",
    "Salma Bennani, Ana Lopes & Theo Morgan",
    "Landscape and Urban Planning",
    2024,
    "Temperature readings from parks and nearby streets reveal how shade and wind shape the cooling effect of green spaces. The analysis separates daytime exposure from heat retained after sunset.",
  ],
  [
    0,
    "Tree canopy, shade and pedestrian comfort in dense neighbourhoods",
    "Omar Khalil & Irene Costa",
    "Environmental Research",
    2022,
    "A walking survey connects the shade available along a route with residents’ reports of thermal comfort. We map where planting could link isolated stretches of shelter.",
  ],
  [
    1,
    "Reading together in multilingual classrooms",
    "Amina Kamau & Isabel Grant",
    "Teaching and Teacher Education",
    2025,
    "Classroom observations and reading diaries trace how teachers move between home and school languages during early literacy lessons.",
  ],
  [
    1,
    "Teaching in the mother tongue and early literacy",
    "Samira Ali & José Martins",
    "International Journal of Educational Research",
    2021,
    "A two-year study follows pupils as they move from first-language instruction to bilingual reading groups in primary schools.",
  ],
  [
    2,
    "Coastal wetlands as a defence against rising seas",
    "Maya Chen & Daniel Okafor",
    "Estuarine, Coastal and Shelf Science",
    2024,
    "We combine shoreline surveys with wave observations to examine how marsh width and vegetation affect the energy reaching coastal communities.",
  ],
  [
    2,
    "Mangrove restoration and coastal flood risk",
    "Rita Santos, Laila Ahmed & Yuki Sato",
    "Ocean & Coastal Management",
    2023,
    "Satellite imagery and local tide records show how the shape of a restored mangrove belt influences its ability to buffer storm surges.",
  ],
  [
    3,
    "Making sense of mixed methods in education research",
    "Fatima Noor & Leon Park",
    "Research Methods",
    2025,
    "A practical comparison of methods for linking interview evidence to survey responses in community education.",
  ],
  [
    3,
    "Sampling across sites in comparative field studies",
    "Julia Santos & Erin Cole",
    "Field Methods",
    2024,
    "We consider how field teams sample sites with different population sizes and how they document those choices.",
  ],
  [
    1,
    "Reading fluency in multilingual schools",
    "Eva Lima & Adam Chen",
    "Education Review",
    2023,
    "A longitudinal study of multilingual primary classrooms and literacy.",
  ],
] as const;
type Paper = (typeof papers)[number];
type Mode = ReturnType<typeof detectSearchMode>;
type Entry = { text: string; when: string; topic: number; mode: Mode; recent?: boolean };
const history: Entry[] = [
  { text: "How do urban trees reduce heat in cities?", when: "12 min ago", topic: 0, mode: "research" },
  { text: "Mother tongue instruction and early literacy", when: "Yesterday", topic: 1, mode: "search" },
  { text: "Coastal wetlands and flood risk", when: "3 days ago", topic: 2, mode: "search" },
  { text: "Multilingual classrooms", when: "Last week", topic: 1, mode: "search" },
  { text: "Mangrove restoration", when: "Last week", topic: 2, mode: "search" },
];
function matches(text: string) {
  const words = text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(
      (w) =>
        w.length > 3 &&
        ![
          "does",
          "what",
          "when",
          "where",
          "about",
          "from",
          "with",
          "which",
          "have",
          "that",
          "this",
          "into",
          "between",
        ].includes(w),
    );
  return papers.filter(
    (p) =>
      !text.trim() ||
      words.some((w) => p.slice(1).join(" ").toLowerCase().includes(w.replace(/s$/, ""))) ||
      p.slice(1).join(" ").toLowerCase().includes(text.toLowerCase()),
  );
}

const pageSize = 4;
function Desk() {
  const [page, setPage] = useState("Library");
  const [night, setNight] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, pick] = useState<Mode>();
  const [recent, setRecent] = useState(false);
  const [filters, showFilters] = useState(false);
  const [log, setLog] = useState(history);
  const [saved, save] = useState<Paper[]>([
    papers[0],
    papers[3],
    papers[5],
    papers[7],
    papers[1],
    papers[6],
    papers[4],
    papers[2],
  ]);
  const [opened, open] = useState<Paper>();
  const [submitted, submit] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [stars, star] = useState<Paper[]>([papers[0], papers[7]]);
  const [grid, setGrid] = useState(false);
  const [order, sort] = useState(0);
  const [term, filter] = useState("");
  const [folders, create] = useState(["Urban climate", "Education", "Coastal ecology", "Methods"]);
  const [locations, move] = useState<number[]>(papers.map((p) => p[0]));
  const [folder, select] = useState(-1);
  const [creating, add] = useState(false);
  const [draft, write] = useState("");
  const mode = picked ?? detectSearchMode(query, "en");
  function visit(next: string, id = -1) {
    select(id);
    filter("");
    add(false);
    write("");
    open(undefined);
    setPage(next);
    showFilters(false);
    setLimit(pageSize);
    if (next !== "Results") {
      setQuery("");
      pick(undefined);
      setRecent(false);
    }
  }
  function search(text: string, kind: Mode, narrow: boolean) {
    const value = text.trim();
    setQuery(value);
    submit(value);
    pick(!value || kind === detectSearchMode(value, "en") ? undefined : kind);
    setRecent(narrow);
    if (value)
      setLog((old) => [
        { text: value, when: "Just now", topic: matches(value)[0]?.[0] ?? -1, mode: kind, recent: narrow },
        ...old.filter((item) => item.text !== value),
      ]);
    visit("Results");
  }
  function chooseYear(enabled: boolean) {
    setRecent(enabled);
    if (page === "Results") {
      setLimit(pageSize);
      setLog((old) => old.map((item) => (item.text === submitted ? { ...item, recent: enabled } : item)));
    }
  }
  const home = page === "Search",
    library = page === "Library",
    favorites = page === "Starred";
  const inLibrary = library || favorites;
  const locate = (p: Paper) => locations[papers.indexOf(p)];
  const items = inLibrary
    ? saved.filter(
        (p) =>
          (!favorites || stars.includes(p)) &&
          (folder < 0 || locate(p) === folder) &&
          p.join(" ").toLowerCase().includes(term.toLowerCase()),
      )
    : matches(submitted).filter((p) => !recent || p[4] >= 2024);
  if (order === 1) items.sort((a, b) => b[4] - a[4]);
  if (order === 2) items.sort((a, b) => a[1].localeCompare(b[1]));
  const title = folder >= 0 ? folders[folder] : page;
  const collectionList = folders.map((name, i) => ({ name, i, count: saved.filter((p) => locate(p) === i).length }));
  const nav = (
    [
      ["Search", Search],
      ["Library", Library],
      ["Starred", Star],
      ["History", History],
    ] as const
  ).map(([label, Icon]) => (
    <button
      key={label}
      aria-pressed={folder < 0 && (page === "Results" ? "Search" : page) === label}
      onClick={() => visit(label)}
    >
      <Icon width={21} height={21} />
      {label}
    </button>
  ));
  function toggleStar(p: Paper) {
    if (!saved.includes(p)) save([p, ...saved]);
    star(stars.includes(p) ? stars.filter((v) => v !== p) : [p, ...stars]);
  }
  const thumb = (p: Paper) => <Thumbnail index={locate(p)} journal={p[3]} title={p[1]} />;
  const starButton = (p: Paper) => (
    <button
      className="star"
      aria-label={(stars.includes(p) ? "Unstar " : "Star ") + p[1]}
      aria-pressed={stars.includes(p)}
      onClick={() => toggleStar(p)}
    >
      <Star className={stars.includes(p) ? "fill-current" : ""} width={22} height={22} />
    </button>
  );
  const shelf = (
    <div className="folders">
      {collectionList.map(({ name, i, count }) => (
        <button key={name} onClick={() => visit("Library", i)}>
          <Cover name={name} index={i} count={count} />
        </button>
      ))}
    </div>
  );
  return (
    <div className={"desk" + (night ? " dark" : "")}>
      <aside>
        <button className="brand" onClick={() => visit("Library")}>
          <i />
          Openscholar
        </button>
        <nav>{nav}</nav>
        <div className="side">
          <h3>Collections</h3>
          {collectionList.map(({ name, i, count }) => (
            <button aria-pressed={folder === i} key={name} onClick={() => visit("Library", i)}>
              <Folder className={"hue" + (i % 4)} size={19} />
              <span>{name}</span>
              <small>{count}</small>
            </button>
          ))}
        </div>
        <div className="identity">
          <i />
          <span>
            Amina Kamau<small>Personal workspace</small>
          </span>
        </div>
        <button className="theme" aria-label={night ? "Light mode" : "Dark mode"} onClick={() => setNight(!night)}>
          {night ? <Sun size={21} /> : <Moon size={21} />}
        </button>
      </aside>
      <main>
        {opened ? (
          <div className="detail">
            <button className="back" onClick={() => open(undefined)}>
              <ArrowLeft size={19} />
              Back to {title}
            </button>
            <section>
              {thumb(opened)}
              <div>
                <small>
                  {opened[3]} &nbsp; / &nbsp; {opened[4]}
                </small>
                <h1>{opened[1]}</h1>
                <p>{opened[2]}</p>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => {
                      if (saved.includes(opened)) {
                        save(saved.filter((p) => p !== opened));
                        star(stars.filter((p) => p !== opened));
                      } else save([opened, ...saved]);
                    }}
                  >
                    {saved.includes(opened) ? <Check size={18} /> : <BookmarkPlus size={18} />}
                    {saved.includes(opened) ? "Saved" : "Save to library"}
                  </button>
                  {saved.includes(opened) && (
                    <select
                      aria-label="Collection"
                      value={locate(opened)}
                      onChange={(e) =>
                        move(locations.map((id, i) => (papers[i] === opened ? Number(e.target.value) : id)))
                      }
                    >
                      {folders.map((name, i) => (
                        <option key={name} value={i}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                  {starButton(opened)}
                </div>
                <h2>Abstract</h2>
                <p>{opened[5]}</p>
              </div>
            </section>
          </div>
        ) : (
          <>
            {folder >= 0 && (
              <button className="back" onClick={() => visit("Library")}>
                <ArrowLeft size={18} />
                Library
              </button>
            )}
            <header>
              <h1>{home ? "Search papers" : title}</h1>
              {inLibrary && (
                <label>
                  <Search size={20} />
                  <input
                    type="search"
                    value={term}
                    placeholder="Find in library"
                    aria-label="Find in library"
                    onChange={(e) => {
                      filter(e.target.value);
                      setLimit(pageSize);
                    }}
                  />
                </label>
              )}
              {library && folder < 0 && (
                <button className="primary new" aria-expanded={creating} onClick={() => add(!creating)}>
                  {creating ? <X size={18} /> : <Plus size={19} />}
                  <span>{creating ? "Cancel" : "New collection"}</span>
                </button>
              )}
            </header>
            {creating && (
              <form
                className="create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  create([...folders, draft.trim()]);
                  write("");
                  add(false);
                  filter("");
                }}
              >
                <input
                  aria-label="Collection name"
                  placeholder="Collection name"
                  maxLength={38}
                  required
                  value={draft}
                  onChange={(e) => write(e.target.value)}
                />
                <button
                  className="primary"
                  disabled={!draft.trim() || folders.some((n) => n.toLowerCase() === draft.trim().toLowerCase())}
                >
                  Create
                </button>
              </form>
            )}
            {library && folder < 0 && !term && shelf}
            {(home || page === "Results") && !opened && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  search(query, mode, recent);
                }}
              >
                <textarea
                  rows={2}
                  aria-label="Research query"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) pick(undefined);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={mode === "search" ? copy.searchPlaceholder : copy.researchPlaceholder}
                />
                <div className="tools">
                  <div className="modes" data-question={mode === "research"}>
                    <button type="button" aria-pressed={mode === "search"} onClick={() => pick("search")}>
                      <Search size={17} />
                      Keywords
                    </button>
                    <button type="button" aria-pressed={mode === "research"} onClick={() => pick("research")}>
                      <AiIcon size={17} />
                      Question
                    </button>
                  </div>
                  <button
                    type="button"
                    className="filter"
                    aria-expanded={filters}
                    onClick={() => showFilters(!filters)}
                  >
                    <SlidersHorizontal size={17} />
                    {recent ? "2024+" : "Filters"}
                  </button>
                  <button className="go" aria-label="Search papers">
                    <span>Search</span>
                    <ArrowRight size={21} />
                  </button>
                </div>
                <div className={filters ? "year-panel shown" : "year-panel"} inert={!filters}>
                  <div>
                    <div className="options">
                      <span>Publication year</span>
                      {[false, true].map((v) => (
                        <button type="button" key={String(v)} aria-pressed={recent === v} onClick={() => chooseYear(v)}>
                          {recent === v && <Check size={14} />}
                          {v ? "Since 2024" : "Any year"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </form>
            )}
            {home || page === "History" ? (
              <section className="history">
                {home && (
                  <div className="toolbar">
                    <h2>Recent searches</h2>
                    <button onClick={() => visit("History")}>
                      View all <ArrowRight size={17} />
                    </button>
                  </div>
                )}
                {log.slice(0, home ? 3 : limit).map((item) => (
                  <button className="row" key={item.text} onClick={() => search(item.text, item.mode, !!item.recent)}>
                    <History size={20} />
                    <span>{item.text}</span>
                    <small>{item.when}</small>
                    <ArrowUpRight size={19} />
                  </button>
                ))}
                {!home && log.length > limit && (
                  <button className="more" onClick={() => setLimit(limit + pageSize)}>
                    Show more
                  </button>
                )}
                {home && (
                  <>
                    <h2>Collections</h2>
                    {shelf}
                  </>
                )}
              </section>
            ) : (
              <>
                <div className="toolbar">
                  <h2>
                    {library && folder < 0 && !term ? "All papers" : "Papers"} <small>{items.length}</small>
                  </h2>
                  <button className="sort" onClick={() => sort((order + 1) % 3)}>
                    <ArrowUpDown size={17} />
                    {[inLibrary ? "Recently added" : "Relevance", "Newest first", "Title"][order]}
                  </button>
                  <div className="switch">
                    <button aria-label="List view" aria-pressed={!grid} onClick={() => setGrid(false)}>
                      <List size={20} />
                    </button>
                    <button aria-label="Grid view" aria-pressed={grid} onClick={() => setGrid(true)}>
                      <LayoutGrid size={19} />
                    </button>
                  </div>
                </div>
                <div className={grid ? "grid" : "list"}>
                  {items.slice(0, limit).map((p) => (
                    <article key={p[1]}>
                      <button className="record" onClick={() => open(p)}>
                        {thumb(p)}
                        <span>
                          <strong>{p[1]}</strong>
                          <small>
                            {p[2]} <b>/</b> {p[4]}
                          </small>
                        </span>
                      </button>
                      {saved.includes(p) ? (
                        <button className="where" onClick={() => visit("Library", locate(p))}>
                          <Folder size={17} className={"hue" + (locate(p) % 4)} />
                          {folders[locate(p)]}
                        </button>
                      ) : (
                        <button className="where" onClick={() => save([p, ...saved])}>
                          <BookmarkPlus size={18} />
                          Save
                        </button>
                      )}
                      {starButton(p)}
                      <button className="arrow" aria-label={"Open " + p[1]} onClick={() => open(p)}>
                        <ChevronRight size={18} />
                      </button>
                    </article>
                  ))}
                </div>
                {!items.length && (
                  <div className="empty">
                    <h2>
                      {term || page === "Results"
                        ? "No matches"
                        : favorites
                          ? "No starred papers yet"
                          : "No papers here yet"}
                    </h2>
                    <button
                      className="primary"
                      onClick={() => {
                        if (term) filter("");
                        else if (folder >= 0 || favorites) visit("Library");
                        else search("", "search", false);
                      }}
                    >
                      {term ? "Clear search" : folder >= 0 || favorites ? "Browse library" : "Browse all papers"}
                      <ArrowRight size={17} />
                    </button>
                    {folder >= 0 && <p>Open a saved paper to move it here.</p>}
                  </div>
                )}
                {items.length > limit && (
                  <button className="more" onClick={() => setLimit(limit + pageSize)}>
                    Show more
                  </button>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Desk />);
