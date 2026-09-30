// Built-in starter templates. Using one creates a draft copy in the organisation — never auto-published.
import { newStepId, type PbConfig } from "./types";

export type PbTemplate = { key: string; name: string; category: string; purpose: string; build: () => PbConfig };

const step = (name: string, type: PbConfig["steps"][number]["type"], role: string, instruction: string) =>
  ({ id: newStepId(), name, type, role, instruction, model: "auto", enabled: true });

export const TEMPLATES: PbTemplate[] = [
  {
    key: "customer-feedback", name: "Customer feedback analysis", category: "Analysis",
    purpose: "Turn raw customer feedback into themes, sentiment and recommended actions.",
    build: () => ({
      inputs: [{ name: "feedback", label: "Customer feedback", type: "long_text", required: true }],
      steps: [
        step("Find themes", "analyse", "Analyst", "Group this feedback into its main themes with counts: {{feedback}}"),
        step("Judge sentiment", "analyse", "Analyst", "For each theme, give overall sentiment and one representative quote."),
        step("Recommend actions", "generate", "Planner", "Recommend the three most valuable actions, ordered by impact."),
      ],
      output: { format: "Short report: themes, sentiment, actions" },
      evaluations: [{ name: "Has actions", type: "contains", value: "action", required: false }],
    }),
  },
  {
    key: "research-brief", name: "Research brief", category: "Research",
    purpose: "Research a topic and produce a concise, balanced brief.",
    build: () => ({
      inputs: [{ name: "topic", label: "Topic", type: "text", required: true }, { name: "audience", label: "Audience", type: "text", required: false, default_value: "executives" }],
      steps: [
        step("Gather key facts", "research", "Researcher", "List the most important facts and open questions about {{topic}}."),
        step("Write the brief", "generate", "Writer", "Write a one-page brief on {{topic}} for {{audience}}."),
        step("Check balance", "review", "Reviewer", "Review the brief for gaps and one-sidedness, then return the improved final brief."),
      ],
      output: { format: "One-page brief" },
      evaluations: [{ name: "Not too long", type: "max_length", value: "6000", required: false }],
    }),
  },
  {
    key: "support-reply", name: "Support reply draft", category: "Support",
    purpose: "Draft a helpful, on-brand reply to a customer support message.",
    build: () => ({
      inputs: [{ name: "message", label: "Customer message", type: "long_text", required: true }, { name: "policy", label: "Relevant policy", type: "long_text", required: false }],
      steps: [
        step("Understand the issue", "analyse", "Analyst", "Summarise what the customer needs: {{message}}. Policy: {{policy}}"),
        step("Draft the reply", "generate", "Writer", "Write a warm, clear reply that resolves the issue within policy."),
        step("Tone check", "review", "Editor", "Tighten the reply and remove any promises the policy doesn't allow. Return only the final reply."),
      ],
      output: { format: "Email reply" },
      evaluations: [{ name: "Reasonable length", type: "max_length", value: "2500", required: true }],
    }),
  },
  {
    key: "meeting-summary", name: "Meeting summary", category: "Operations",
    purpose: "Summarise a meeting transcript into decisions, owners and next steps.",
    build: () => ({
      inputs: [{ name: "transcript", label: "Transcript or notes", type: "long_text", required: true }],
      steps: [
        step("Extract decisions", "summarise", "Analyst", "List decisions made and open questions in: {{transcript}}"),
        step("Assign next steps", "generate", "Planner", "List next steps with owner and due date where mentioned."),
      ],
      output: { format: "Decisions, open questions, next steps" },
      evaluations: [],
    }),
  },
  {
    key: "content-rewrite", name: "Content rewrite", category: "Writing",
    purpose: "Rewrite content for a new audience and length while keeping the meaning.",
    build: () => ({
      inputs: [{ name: "content", label: "Original content", type: "long_text", required: true }, { name: "audience", label: "New audience", type: "text", required: true }],
      steps: [
        step("Rewrite", "transform", "Writer", "Rewrite this for {{audience}}: {{content}}"),
        step("Edit", "review", "Editor", "Make it clearer and shorter without losing meaning. Return only the final text."),
      ],
      output: { format: "Rewritten text" },
      evaluations: [],
    }),
  },
  {
    key: "data-extract", name: "Structured data extraction", category: "Data",
    purpose: "Pull structured fields out of unstructured text as JSON.",
    build: () => ({
      inputs: [{ name: "text", label: "Source text", type: "long_text", required: true }, { name: "fields", label: "Fields to extract", type: "text", required: true, default_value: "name, company, email, request" }],
      steps: [
        step("Extract fields", "transform", "Analyst", "Extract these fields: {{fields}} from: {{text}}. Return only a JSON object; use null when missing."),
      ],
      output: { format: "JSON object" },
      evaluations: [{ name: "Valid JSON", type: "valid_json", value: "", required: true }],
    }),
  },
];
