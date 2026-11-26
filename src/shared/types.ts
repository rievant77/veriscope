export type AIProviderType =
  | 'agy'
  | 'claude'
  | 'gemini'
  | 'codex'
  | 'ollama'
  | 'lmstudio'
  | 'custom-api';

export type BrowserMode = 'managed-headed' | 'managed-headless' | 'cdp-attach';

export type TestPillar =
  | 'functional'
  | 'prd-compliance'
  | 'console-network'
  | 'performance'
  | 'ui-security';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type RunStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface AuthCredentials {
  loginUrl?: string;
  usernameField?: string;
  passwordField?: string;
  username?: string;
  password?: string;
  storageStatePath?: string;
}

export interface Project {
  id: string;
  name: string;
  targetUrl: string;
  repoPath?: string;
  prdText?: string;
  aiProvider: AIProviderType;
  aiModel?: string;
  ollamaBaseUrl?: string;
  customApiBaseUrl?: string;
  customApiKey?: string;
  browserMode: BrowserMode;
  cdpUrl?: string;
  pillars: TestPillar[];
  auth?: AuthCredentials;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  targetUrl: string;
  repoPath?: string;
  prdText?: string;
  aiProvider: AIProviderType;
  aiModel?: string;
  ollamaBaseUrl?: string;
  customApiBaseUrl?: string;
  customApiKey?: string;
  browserMode: BrowserMode;
  cdpUrl?: string;
  pillars: TestPillar[];
  auth?: AuthCredentials;
}

export interface StandardizedFeature {
  id: string;
  name: string;
  description: string;
  expectedRoutes: string[];
  acceptanceCriteria: string[];
}

export interface StandardizedPRD {
  projectOverview: string;
  targetUrl: string;
  features: StandardizedFeature[];
  detectedRoutes: string[];
  generatedAt: string;
}

export interface PlannedTestCase {
  id: string;
  pillar: TestPillar;
  title: string;
  featureId?: string;
  targetRoute: string;
  objective: string;
  steps: string[];
  expectedOutcome: string;
  status?: 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
  actualOutcome?: string;
}

export interface TestPlan {
  prd: StandardizedPRD;
  testCases: PlannedTestCase[];
}

export interface SlowRequestMetric {
  url: string;
  method: string;
  status: number;
  durationMs: number;
  sizeBytes: number;
  resourceType: string;
}

export interface PerformanceReport {
  ttfbMs: number;
  fcpMs: number;
  lcpMs: number;
  clsScore: number;
  inpMs?: number;
  domCompleteMs: number;
  loadEventMs: number;
  totalTransferBytes: number;
  requestCount: number;
  slowestRequests: SlowRequestMetric[];
  score: number;
}

export interface FindingEvidence {
  screenshotPath?: string;
  screenshotDataUrl?: string;
  consoleErrors: string[];
  networkErrors: string[];
  domSnippet?: string;
  metricDetails?: Record<string, unknown>;
}

export interface Finding {
  id: string;
  runId: string;
  pillar: TestPillar;
  severity: FindingSeverity;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  url: string;
  stepsToReproduce: string[];
  evidence: FindingEvidence;
  suspectedSourceFile?: string;
  remediation: string;
  aiFixPrompt: string;
  createdAt: string;
}

export type CreateFindingInput = Omit<Finding, 'id' | 'createdAt'>;

export interface RemediationItem {
  id: string;
  priority: number;
  severity: FindingSeverity;
  pillar: TestPillar;
  title: string;
  actionRequired: string;
  suspectedFiles: string[];
  aiFixPrompt: string;
  codeSuggestion?: string;
}

export interface TestCaseExecutionResult {
  id: string;
  title: string;
  pillar: TestPillar;
  targetRoute: string;
  status: 'passed' | 'failed' | 'not-run';
  stepsExecuted: number;
  observation: string;
}

export interface ExecutionRecommendation {
  id: string;
  category:
    | 'prd-coverage'
    | 'performance'
    | 'ux-accessibility'
    | 'security'
    | 'reliability';
  priority: 'high' | 'medium' | 'low';
  title: string;
  rationale: string;
  suggestedAction: string;
}

export interface ExecutionReport {
  executiveVerdict:
    | 'PASS'
    | 'PASS_WITH_RECOMMENDATIONS'
    | 'NEEDS_ATTENTION'
    | 'CRITICAL_FAILURE';
  executiveNarrative: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  notRunCases: number;
  testedRoutes: string[];
  untestedPrdRoutes: string[];
  testCaseResults: TestCaseExecutionResult[];
  recommendations: ExecutionRecommendation[];
}

export interface PrdStepOutlineItem {
  index: number;
  featureId: string;
  featureName: string;
  description: string;
  targetRoute: string;
  steps: string[];
  acceptanceCriteria: string[];
}

export interface PrdStepsOutline {
  projectId: string;
  hasPrd: boolean;
  overview: string;
  routes: string[];
  stepsList: PrdStepOutlineItem[];
}

export interface AgentStepRecord {
  stepNumber: number;
  timestamp: string;
  testCaseId?: string;
  thought: string;
  action: {
    type: 'navigate' | 'click' | 'fill' | 'select' | 'press' | 'assert' | 'done';
    ref?: string;
    selector?: string;
    value?: string;
    url?: string;
    description: string;
  };
  urlAfter: string;
  screenshotDataUrl?: string;
  screenshotPath?: string;
  error?: string;
}

export interface TestRun {
  id: string;
  projectId: string;
  targetUrl: string;
  repoPath?: string;
  aiProvider: AIProviderType;
  aiModel?: string;
  browserMode: BrowserMode;
  cdpUrl?: string;
  pillars: TestPillar[];
  status: RunStatus;
  healthScore?: number;
  summary?: string;
  testPlan?: TestPlan;
  performance?: PerformanceReport;
  remediations?: RemediationItem[];
  executionReport?: ExecutionReport;
  stepsLog?: AgentStepRecord[];
  generatedSpecPaths?: string[];
  createdAt: string;
  completedAt?: string;
}

export interface CreateRunInput {
  projectId: string;
  targetUrl: string;
  repoPath?: string;
  aiProvider: AIProviderType;
  aiModel?: string;
  browserMode: BrowserMode;
  cdpUrl?: string;
  pillars: TestPillar[];
}

export interface CompleteRunInput {
  status: RunStatus;
  healthScore?: number;
  summary?: string;
  testPlan?: TestPlan;
  performance?: PerformanceReport;
  remediations?: RemediationItem[];
  executionReport?: ExecutionReport;
  stepsLog?: AgentStepRecord[];
  generatedSpecPaths?: string[];
}

export interface AIProviderStatus {
  id: AIProviderType;
  name: string;
  available: boolean;
  binaryPathOrUrl?: string;
  authenticated: boolean;
  details: string;
  isDefault?: boolean;
}

export interface CursorTelemetryEvent {
  phase: 'moving' | 'clicking' | 'typing' | 'selecting' | 'idle';
  x: number;
  y: number;
  xPct: number;
  yPct: number;
  boxPct?: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  ref?: string;
  actionLabel: string;
  typedText?: string;
  timestamp: string;
}

export interface WSMessage {
  type:
    | 'run:status'
    | 'run:step'
    | 'run:screenshot'
    | 'run:cursor'
    | 'run:telemetry'
    | 'run:finding'
    | 'run:plan'
    | 'run:completed'
    | 'run:error';
  runId: string;
  timestamp: string;
  payload: unknown;
}
