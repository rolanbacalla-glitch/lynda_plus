# 🏗️ LyndaPlus: Agentic System Architecture

## Overview

LyndaPlus is designed as a distributed **Agentic Research Ecosystem**. It integrates real-time multimodal processing with multi-model AI synthesis to automate the qualitative research pipeline.

## 🔗 Core Infrastructure

The system architecture follows the blueprint established in the "LyndaPlus Agentic Ecosystem" documentation:

### 1. Antigravity Orchestrator

The central nerve center of the platform. It handles:

- **Agent Dispatch**: Routing study scripts to Gemini 1.5 Pro for bias auditing.
- **Media Pipeline**: Managing the ingestion of participant recordings into Cloud Run (europe-west2).
- **Feedback Loops**: Feeding participant cues back into the research script for iterative improvement.

### 2. The Intelligence Layer (Gemini Integration)

We utilise a dual-model strategy to balance speed and depth:

| Component | Model | Responsibility |
|-----------|-------|----------------|
| **Text PII Redaction** | Shared Deterministic Module | Scrubs emails, IBANs (mod-97), cards (Luhn), phones, UK NI, sort codes & postcodes from text. |
| **Synthesis Engine** | Gemini / Ollama | Thematic analysis and insight extraction. |
| **Bias Detector** | Gemini / Ollama | Auditing of research objectives and scripts. |

### 3. Data Governance & Privacy

- **Shared Text Scrubbing**: `src/utils/piiScrubber.ts` runs client-side before submission and server-side on transcripts and synthesis outputs. Video/audio frames are not auto-masked.
- **Insight GraphQL API**: Serves synthesis results to the researcher dashboard via role-based access controls.
- **Sovereignty Layer**: Automated diversity quotas and ethical AI guardrails are built into the recruitment system.

## 📊 Visual System (Stitch Design)

The dashboard leverages **Stitch Visual Components** for state-of-the-art reporting:

- **Dendrograms**: Hierarchical clustering of mental models.
- **Heatmaps**: Multimodal focus tracking (Verbal + Visual engagement).

---
**Status**: Architecture Blueprint Verified for Phase 3 (Automated Execution).
