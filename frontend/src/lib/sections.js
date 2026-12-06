// Form sections per analysis axis, matching each model's real features
// (see Complete_Project_Documentation.md).

const POWER_FIELDS = [
  { key: "GPUs Power Draw", label: "GPU Power Draw (kW)", type: "number", required: true },
  { key: "Non-GPUs Power Draw", label: "Non-GPU Power Draw (kW)", type: "number", required: true },
  { key: "Max GPU Power Utilization", label: "Max GPU Power Utilization", type: "number", required: true },
  { key: "Min GPU Power Utilization", label: "Min GPU Power Utilization", type: "number", required: true },
  { key: "Non-GPU Power Utilization", label: "Non-GPU Power Utilization", type: "number", required: true },
];

const REQUEST_FIELDS = [
  { key: "ContextWindow", label: "Context Window", type: "select", required: true },
  { key: "length", label: "Response Length", type: "select", required: true },
  { key: "Query Length", label: "Query Length (tokens)", type: "number", required: true },
];

// Performance model (best_model.joblib — 29 features):
// Model drives Company / ctx_k / is_reasoning / benchmark lookup.
// NO PUE — it is not an input of the latency model.
export const PERF_SECTIONS = [
  {
    title: "1. AI Model",
    desc: "Model identity drives company, context size, reasoning flag and benchmark scores.",
    fields: [
      { key: "Model", label: "AI Model", type: "model", required: true, placeholder: "Type or pick a model from the dataset…" },
      { key: "Size", label: "Model Size", type: "select", required: true },
    ],
  },
  {
    title: "2. Request & Context",
    desc: "Workload characteristics of the request.",
    fields: REQUEST_FIELDS,
  },
  {
    title: "3. Hardware & Power",
    desc: "Infrastructure hosting the model and its power profile.",
    fields: [
      { key: "Hardware", label: "Hardware", type: "select", required: true },
      { key: "Host", label: "Host / Provider", type: "select", required: true },
      ...POWER_FIELDS,
    ],
  },
];

// Energy model (extra_trees.joblib — 24 features from 12 logical vars):
// NO Model — the energy model does not consume model identity or benchmarks.
export const ENERGY_SECTIONS = [
  {
    title: "1. Model Configuration",
    desc: "Size class of the deployed model.",
    fields: [
      { key: "Size", label: "Model Size", type: "select", required: true },
    ],
  },
  {
    title: "2. Request & Context",
    desc: "Workload characteristics of the request.",
    fields: REQUEST_FIELDS,
  },
  {
    title: "3. Hardware & Power",
    desc: "Infrastructure hosting the model and its power profile.",
    fields: [
      { key: "Hardware", label: "Hardware", type: "select", required: true },
      { key: "Host", label: "Host / Provider", type: "select", required: true },
      ...POWER_FIELDS,
    ],
  },
  {
    title: "4. Site Efficiency",
    desc: "Data-center power usage effectiveness.",
    fields: [
      { key: "PUE", label: "PUE (Power Usage Effectiveness)", type: "number", required: true, hint: "1.0 = perfect efficiency, typically 1.1–1.6" },
    ],
  },
];
