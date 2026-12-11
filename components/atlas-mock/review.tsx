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
} from "@/components/icons";
import { detectSearchMode } from "@/lib/search/detect-mode";
import { home as copy } from "@/messages/en-US.json";
import { Globe, Stamp } from "./plates";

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

function Atlas() {
  const [page, setPage] = useState("Search");
  const [night, setNight] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, pick] = useState<Mode>();
  const [recent, setRecent] = useState(false);
  const [filters, showFilters] = useState(false);
  const [log, setLog] = useState(history);
  const [saved, save] = useState<Paper[]>([papers[1], papers[3], papers[6]]);
  const [opened, open] = useState<Paper>();
  const [submitted, submit] = useState({ text: "", recent: false });
  const [limit, setLimit] = useState(4);
  const mode = picked ?? detectSearchMode(query, "en");
  function visit(next: string) {
    open(undefined);
    setPage(next);
    showFilters(false);
    setLimit(4);
    if (next !== "Results") {
      setQuery("");
      pick(undefined);
      setRecent(false);
    }
  }
  function search(text: string, kind: Mode, narrow: boolean) {
    const value = text.trim();
    setQuery(value);
    submit({ text: value, recent: narrow });
    pick(!value || kind === detectSearchMode(value, "en") ? undefined : kind);
    setRecent(narrow);
    if (value)
      setLog((old) => [
        { text: value, when: "Just now", topic: matches(value)[0]?.[0] ?? -1, mode: kind, recent: narrow },
        ...old.filter((item) => item.text !== value),
      ]);
    visit("Results");
  }
  const home = page === "Search",
    collection = page === "Library";
  const entries = home ? log.slice(0, 3) : log.slice(0, limit);
  const results = collection ? saved : matches(submitted.text).filter((p) => !submitted.recent || p[4] >= 2024);
  const display = opened ? [opened] : results.slice(0, limit);
  const count = page === "History" ? log.length : results.length;
  return (
    <div className={"atlas" + (night ? " night" : "")}>
      <header>
        <div className="bar">
          <button className="brand" onClick={() => visit("Search")}>
            <span />
            Openscholar
          </button>
          <nav>
            {(
              [
                ["Search", Search],
                ["Library", Library],
                ["History", History],
              ] as const
            ).map(([title, Icon]) => (
              <button
                key={title}
                aria-pressed={(page === "Results" ? "Search" : page) === title}
                onClick={() => visit(title)}
              >
                <Icon size={18} />
                {title}
              </button>
            ))}
          </nav>
          <button className="theme" aria-label={night ? "Light mode" : "Dark mode"} onClick={() => setNight(!night)}>
            {night ? <Sun size={21} /> : <Moon size={20} />}
          </button>
        </div>
      </header>
      <main key={opened?.[1] ?? page}>
        {home && (
          <div className="hero">
            <h1>
              What are you
              <br />
              <em>researching?</em>
            </h1>
            <Globe />
          </div>
        )}
        {!home && !opened && page !== "Results" && (
          <h1 className="heading">{collection ? "My library" : "Search history"}</h1>
        )}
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
              <button type="button" className="filter" aria-expanded={filters} onClick={() => showFilters(!filters)}>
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
                    <button type="button" key={String(v)} aria-pressed={recent === v} onClick={() => setRecent(v)}>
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
          <section>
            {home && (
              <div className="title">
                <h2>Recent searches</h2>
                <button onClick={() => visit("History")}>
                  View all <ArrowRight size={18} />
                </button>
              </div>
            )}
            {entries.map((item) => (
              <button className="row" key={item.text} onClick={() => search(item.text, item.mode, !!item.recent)}>
                {item.topic < 0 ? <History size={27} /> : <Stamp topic={item.topic} />}
                <span>{item.text}</span>
                <time>{item.when}</time>
                <ArrowUpRight size={19} />
              </button>
            ))}
          </section>
        ) : (
          <section>
            <div className="title">
              {opened ? (
                <button onClick={() => open(undefined)}>
                  <ArrowLeft size={18} />
                  Back to {collection ? "library" : "results"}
                </button>
              ) : (
                <h2>
                  {count} {count === 1 ? "paper" : "papers"}
                </h2>
              )}
              <small>Sample records</small>
            </div>
            {display.map((p, index) => {
              const [topic, title, authors, journal, year, abstract] = p;
              const kept = saved.includes(p);
              return (
                <article key={title} className={collection || opened ? "" : "numbered"}>
                  {collection || opened ? (
                    <Stamp topic={topic} />
                  ) : (
                    <span className="number">{String(index + 1).padStart(2, "0")}</span>
                  )}
                  <div>
                    <small>
                      {journal} &nbsp; / &nbsp; {year}
                    </small>
                    {opened ? (
                      <h2>{title}</h2>
                    ) : (
                      <button className="paper" onClick={() => open(p)}>
                        {title}&nbsp;
                        <ArrowUpRight size={18} />
                      </button>
                    )}
                    <div className="authors">{authors}</div>
                    {opened && (
                      <>
                        <h3>Abstract</h3>
                        <p>{abstract}</p>
                      </>
                    )}
                  </div>
                  <button
                    className="save"
                    aria-pressed={kept}
                    onClick={() => save((old) => (kept ? old.filter((item) => item !== p) : [p, ...old]))}
                  >
                    {kept ? <Check size={16} /> : <BookmarkPlus size={16} />}
                    {kept ? "Saved" : "Save"}
                  </button>
                </article>
              );
            })}
            {!count && !opened && (
              <div className="empty">
                <h2>{collection ? "No saved papers yet" : "No matches in the sample"}</h2>
                <button onClick={() => search("", "search", false)}>
                  Browse all papers <ArrowRight size={17} />
                </button>
              </div>
            )}
          </section>
        )}
        {!home && !opened && count > limit && (
          <button className="more" onClick={() => setLimit(limit + 4)}>
            Show more
          </button>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Atlas />);
