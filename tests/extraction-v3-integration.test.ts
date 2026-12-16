import { describe, expect, it } from "vitest";
import {
  applyAbstractOnlyPolicy,
  applyEvidencePolicy,
  isUsableAbstract as isUsableAbstractPure,
  normalizeExtractionOutputForQuestion,
  validateSupportEvidenceIds,
} from "../lib/extraction/evidence-policy";
import { MIN_ABSTRACT_LENGTH } from "../convex/extraction/content";

// Matches the Convex-side wrapper in workpoolActions: use the pure
// evidence-policy helper with the production MIN_ABSTRACT_LENGTH.
const isUsableAbstract = (abstract?: string | null) =>
  isUsableAbstractPure(abstract, MIN_ABSTRACT_LENGTH);

/**
 * Local replica of the non-exported RetrievalCandidate from workpoolActions.
 * Kept in sync manually; shape must match for validateSupportEvidenceIds / applyEvidencePolicy.
 */
type TestRetrievalCandidate = {
  unit: {
    evidenceId: string;
    page: number;
    charRange: [number, number];
    text: string;
    section?: string;
    tokens: string[];
    anchorConfidence: number;
    source: string;
  };
  denseScore?: number;
  lexicalScore?: number;
  fusedScore?: number;
  rerankScore?: number;
};

describe("V3.2 evidence policy", () => {
  const evidencePool: TestRetrievalCandidate[] = [
    {
      unit: {
        evidenceId: "ev_2_120_280_abc123",
        page: 2,
        charRange: [120, 280] as [number, number],
        text: "The assessment identified approximately 650 studies, of which over 270 were coded and analyzed.",
        section: "methods",
        tokens: ["assessment", "identified", "650", "studies", "270", "coded", "analyzed"],
        anchorConfidence: 1,
        source: "pdfjs_chunks",
      },
      denseScore: 0.72,
      lexicalScore: 1.46,
      fusedScore: 0.031,
    },
    {
      unit: {
        evidenceId: "ev_2_300_420_def456",
        page: 2,
        charRange: [300, 420] as [number, number],
        text: "The review focused on studies published since 2005 and included expert reports.",
        section: "methods",
        tokens: ["review", "studies", "published", "2005", "expert", "reports"],
        anchorConfidence: 1,
        source: "pdfjs_chunks",
      },
      denseScore: 0.55,
      lexicalScore: 1.02,
      fusedScore: 0.024,
    },
  ];

  it("never treats a null answer as grounded even with a selected passage", () => {
    const policy = applyEvidencePolicy({ extracted: { answer: null, confidence: 0, reasoning: "Not reported", supportEvidenceIds: [evidencePool[0].unit.evidenceId] }, validated: evidencePool, fallbackCandidates: evidencePool });
    expect(policy).toMatchObject({ answer: null, confidence: 0, citationStatus: "insufficient_evidence", selectedCandidates: [] });
  });

  it("keeps an uncited abstract answer best effort when PDFs are disabled", () => {
    expect(applyAbstractOnlyPolicy({ extracted: { answer: 0, confidence: 0, reasoning: "No supporting passage selected", supportEvidenceIds: [] }, pdfEnabled: false, validatedCount: 0 })).toMatchObject({ answer: 0, confidence: 0, citationStatus: "best_effort" });
  });

  it("grounds a cited abstract answer without capping its confidence, but keeps null unsupported", () => {
    const extracted = { answer: 0, confidence: 0.94, reasoning: "No adverse events occurred.", supportEvidenceIds: ["abstract-unit"] };
    expect(applyAbstractOnlyPolicy({ extracted, pdfEnabled: true, validatedCount: 1 })).toMatchObject({ answer: 0, confidence: 0.94, citationStatus: "grounded", strictNull: false });
    expect(applyAbstractOnlyPolicy({ extracted: { ...extracted, answer: null }, pdfEnabled: true, validatedCount: 1 })).toMatchObject({ answer: null, citationStatus: "insufficient_evidence", strictNull: true });
  });

  it("shows no passage for an answer only the paper's title bears out", () => {
    const extracted = { answer: "Uganda", confidence: 0.95, reasoning: "The title names the country.", supportEvidenceIds: ["title"] };
    const validated = validateSupportEvidenceIds(extracted.supportEvidenceIds, evidencePool);
    // The nearest passages say nothing of the country: beside the answer they would read as its evidence.
    expect(applyEvidencePolicy({ extracted, validated, fallbackCandidates: evidencePool })).toMatchObject({ answer: "Uganda", citationStatus: "best_effort", strictNull: false, selectedCandidates: [] });
    // With no passage retrieved at all, the answer is kept too.
    expect(applyEvidencePolicy({ extracted, validated: [], fallbackCandidates: [] })).toMatchObject({ answer: "Uganda", selectedCandidates: [] });
    // A passage cited beside the title is shown.
    const both = { ...extracted, supportEvidenceIds: ["title", evidencePool[0]!.unit.evidenceId] };
    expect(applyEvidencePolicy({ extracted: both, validated: validateSupportEvidenceIds(both.supportEvidenceIds, evidencePool), fallbackCandidates: evidencePool })).toMatchObject({ citationStatus: "grounded", selectedCandidates: [evidencePool[0]] });
  });

  it("returns grounded when valid support IDs are present", () => {
    const validated = validateSupportEvidenceIds(
      ["ev_2_120_280_abc123"],
      evidencePool
    );
    const policy = applyEvidencePolicy({
      extracted: {
        answer: "over 270 coded studies out of approximately 650 identified",
        confidence: 0.92,
        reasoning: "Directly supported by methods evidence.",
        supportEvidenceIds: ["ev_2_120_280_abc123"],
      },
      validated,
      fallbackCandidates: evidencePool,
    });

    expect(policy.citationStatus).toBe("grounded");
    expect(policy.strictNull).toBe(false);
    expect(policy.selectedCandidates).toHaveLength(1);
    expect(policy.selectedCandidates[0].unit.evidenceId).toBe("ev_2_120_280_abc123");
  });

  it("returns best_effort with fallback citations when model omits valid IDs", () => {
    const validated = validateSupportEvidenceIds(["unknown"], evidencePool);
    const policy = applyEvidencePolicy({
      extracted: {
        answer: "over 270 coded studies",
        confidence: 0.9,
        reasoning: "Likely supported by nearby evidence.",
        supportEvidenceIds: [],
      },
      validated,
      fallbackCandidates: evidencePool,
    });

    expect(policy.citationStatus).toBe("best_effort");
    expect(policy.strictNull).toBe(false);
    expect(policy.answer).toBe("over 270 coded studies");
    expect(policy.selectedCandidates.length).toBeGreaterThan(0);
    expect(policy.confidence).toBeLessThanOrEqual(0.45);
  });

  it("returns insufficient_evidence only when no support and no fallback candidates exist", () => {
    const validated = validateSupportEvidenceIds(["unknown"], evidencePool);
    const policy = applyEvidencePolicy({
      extracted: {
        answer: "270",
        confidence: 0.7,
        reasoning: "Unsupported answer.",
        supportEvidenceIds: ["unknown"],
      },
      validated,
      fallbackCandidates: [],
    });

    expect(policy.citationStatus).toBe("insufficient_evidence");
    expect(policy.strictNull).toBe(true);
    expect(policy.answer).toBeNull();
    expect(policy.selectedCandidates).toHaveLength(0);
  });

  it("returns best_effort for abstract-only non-null answers with confidence capped", () => {
    const policy = applyAbstractOnlyPolicy({
      extracted: {
        answer: "273 studies",
        confidence: 0.94,
        reasoning: "Abstract states the number of retained studies.",
        supportEvidenceIds: [],
      },
      pdfEnabled: true,
      validatedCount: 0,
    });

    expect(policy.citationStatus).toBe("best_effort");
    expect(policy.strictNull).toBe(false);
    expect(policy.answer).toBe("273 studies");
    expect(policy.confidence).toBeLessThanOrEqual(0.7);
  });

  it("returns insufficient_evidence for abstract-only null answers", () => {
    const policy = applyAbstractOnlyPolicy({
      extracted: {
        answer: null,
        confidence: 0.52,
        reasoning: "Abstract does not contain the requested metric.",
        supportEvidenceIds: [],
      },
      pdfEnabled: true,
      validatedCount: 0,
    });

    expect(policy.citationStatus).toBe("insufficient_evidence");
    expect(policy.strictNull).toBe(true);
    expect(policy.answer).toBeNull();
  });

  it("treats abstracts shorter than threshold as unusable", () => {
    expect(isUsableAbstract(undefined)).toBe(false);
    expect(isUsableAbstract("short abstract")).toBe(false);
    expect(isUsableAbstract("a".repeat(80))).toBe(true);
  });

  it("preserves array spelling, Unicode, punctuation and order within the eight-item contract", () => {
    const normalized = normalizeExtractionOutputForQuestion("array", {
      answer: [
        " العربية ",
        "中文",
        "Français; créole",
        "English, UK",
        "العربية",
        "GPT-4",
        "GitHub Copilot",
        "CodeLlama",
        "StarCoder",
        "Mistral",
      ],
      confidence: 0.9,
      reasoning: "test",
      supportEvidenceIds: [],
    });

    expect(normalized.answer).toEqual(["العربية", "中文", "Français; créole", "English, UK", "GPT-4", "GitHub Copilot", "CodeLlama", "StarCoder"]);
    expect(normalized.confidence).toBe(0.9);
  });

  it("reduces confidence when array answers are mostly generic terms", () => {
    const normalized = normalizeExtractionOutputForQuestion("array", {
      answer: [
        "Machine Learning",
        "Deep Learning",
        "Neural Networks",
        "Transformer Architecture",
        "GPT-4",
      ],
      confidence: 0.8,
      reasoning: "test",
      supportEvidenceIds: [],
    });

    expect(normalized.confidence).toBeLessThan(0.8);
    expect(normalized.confidence).toBeGreaterThanOrEqual(0);
  });
});
