export interface DayData {
  date: string;
  downloads: number;
  updates: number;
  proceeds: number;
  impressions: number;
  pageViews: number;
  sessions: number;
  installs: number;
  deletions: number;
}

export type DownloadsDayData = Pick<DayData, "date" | "downloads" | "updates" | "proceeds">;

export interface CountryData {
  country: string;
  downloads: number;
  impressions: number;
  pageViews: number;
}

export interface VisibilityDayData {
  date: string;
  score: number;
  trackedKeywords: number;
}

export interface VisibilityData {
  series: VisibilityDayData[];
  trackedKeywords: number;
  current: number | null;
  previous: number | null;
  top10: number;
  top50: number;
}

export interface DownloadsData {
  byDay: DayData[];
  byCountry: CountryData[];
  countrySeries: string[];
  byCountryDay: ({ date: string } & Record<string, number | string>)[];
  sourceTypes: string[];
  bySourceDay: ({ date: string } & Record<string, number | string>)[];
}

export interface PlatformVersionData {
  iosVersion: string;
  impressions: number;
  pageViews: number;
  taps: number;
  sessions: number;
}

export interface PlatformsData {
  byVersion: PlatformVersionData[];
}

export interface RetentionData {
  curve: { day: number; retention: number; activeDevices: number; cohortDevices: number }[];
  d1: number | null;
  d7: number | null;
  d30: number | null;
  avgSessionSeconds: number | null;
  totalSessions: number;
}

export interface RevenueCatDetail {
  id: string;
  customerId: string;
  productId: string;
  store: string;
  environment: string;
  eventType: string;
  periodType: string;
  isTrialConversion: boolean;
  renewalNumber: number | null;
  transactionId: string | null;
  country: string | null;
  proceedsUsd: number;
  grossUsd: number;
  customer: {
    platform: string | null;
    platformVersion: string | null;
    appVersion: string | null;
    country: string | null;
    attributes: Record<string, string | null>;
  } | null;
}

export interface PurchaseData {
  date: string;
  source: "App Store Connect" | "RevenueCat";
  type: string;
  contentName: string;
  paymentMethod: string;
  territory: string;
  purchases: number;
  proceedsUsd: number;
  salesUsd: number;
  payingUsers: number;
  revenueCat: RevenueCatDetail | null;
}

export interface LtvPoint {
  date: string;
  cumulativeDownloads: number;
  cumulativeRevenue: number;
  ltv: number;
}

export interface LtvData {
  byDay: LtvPoint[];
  currentLtv: number;
}

export interface TrialPotential {
  reportDate: string | null;
  trialCount: number;
  potentialProceedsUsd: number | null;
  unpricedTrials: number;
  countryTotals: {
    country: string;
    trialCount: number;
    proceedsUsd: number;
  }[];
}

export interface PayingUsersByCountry {
  country: string;
  payingUsers: number;
  hadTrial: boolean;
}

export interface AnalyticsSummary {
  totalDownloads: number;
  totalProceeds: number;
  totalRevenue: number;
  totalImpressions: number;
  totalPageViews: number;
  totalSessions: number;
  totalPayingUsers: number;
  minimumOsVersion: string | null;
  impressionsBelowMinOs: number | null;
  conversionRate: number | null;
  avgRating: number | null;
  reviewCount: number;
  lastSyncAt: string | null;
}

export interface Review {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  reviewerNickname: string | null;
  territory: string | null;
  reviewedAt: string;
}

export interface RatingsData {
  byDay: { date: string; rating: number; ratingsCount: number | null }[];
  current: { rating: number | null; ratingsCount: number | null };
}

export interface RatingSummaryByStorefront {
  storefront: string;
  ratingCount: number;
  reviewCount: number;
  ratingOneCount: number;
  ratingTwoCount: number;
  ratingThreeCount: number;
  ratingFourCount: number;
  ratingFiveCount: number;
  averageRating: number;
}

export interface RatingSummary {
  ratingCount: number;
  reviewCount: number;
  ratingOneCount: number;
  ratingTwoCount: number;
  ratingThreeCount: number;
  ratingFourCount: number;
  ratingFiveCount: number;
  averageRating: number | null;
  syncedAt: string | null;
  byStorefront: RatingSummaryByStorefront[];
}

export interface AppItem {
  id: string;
  bundleId: string;
  name: string;
  displayName: string | null;
  isOwnApp: boolean;
  isTemporary: boolean;
  screenshotsLocked: boolean;
  rating: number | null;
  ratingsCount: number | null;
  iconUrl: string | null;
  accentColor: string | null;
  subtitle: string | null;
  competitorCount: number;
  inAppPurchases: { name: string; price: string | null; kind: string }[];
  updatedAt: string;
}

export interface AscApp {
  ascId: string;
  name: string;
  bundleId: string;
  sku: string | null;
  primaryLocale: string | null;
  iconUrl: string | null;
}

export interface StoreApp {
  trackId: string;
  name: string;
  bundleId: string;
  sellerName: string;
  iconUrl: string | null;
  rating: number | null;
  ratingsCount: number | null;
  genre: string | null;
}

export interface AppInfo {
  name: string;
  displayName: string | null;
  bundleId: string;
  title: string;
  subtitle: string;
  keywords: string;
  rating: number;
  ratingsCount: number;
  iconUrl: string;
  accentColor: string | null;
}

export interface Stats {
  apps: number;
  snapshots: number;
  keywords: number;
  rankings: number;
  pendingSuggestions: number;
  appliedSuggestions: number;
  jobs: number;
}

export interface DashboardConfig {
  bundleId: string;
  country: string;
  locales: string;
  hasASC: boolean;
  hasRevenueCat: boolean;
  hasSearchAds: boolean;
  scrapeInterval: number;
}

export interface LastJob {
  type: string;
  status: string;
  createdAt: string;
  itemsCount: number;
}

export interface RecentSuggestion {
  id: string;
  type: string;
  locale: string;
  value: string;
  confidence: number;
  status: string;
  createdAt: string;
}

export interface DashboardData {
  app: AppInfo | null;
  stats: Stats;
  config: DashboardConfig;
  lastJob: LastJob | null;
  recentSuggestions: RecentSuggestion[];
}

export interface Job {
  id: string;
  type: string;
  status: string;
  result: string | null;
  error: string | null;
  itemsCount: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface Keyword {
  id: string;
  term: string;
  country: string;
  language: string;
  popularity: number | null;
  difficulty: number | null;
  searchVolume: number | null;
  ourRank: number | null;
  rankTrend: number | null;
  // topCompetitor: { name: string; rank: number } | null;
  topCompetitors: { name: string; iconUrl: string | null; rank: number }[];
  suggestionCount: number;
  groupId: string | null;
  updatedAt: string;
}

export interface KeywordGroup {
  id: string;
  name: string;
  sortOrder: number;
}

export interface RankingEntry {
  rank: number | null;
  appName: string;
  appBundleId: string;
  country: string;
  trackedAt: string;
}

export interface KeywordCompetitorRow {
  bundleId: string;
  name: string;
  iconUrl: string | null;
  rank: number | null;
  isTracked: boolean;
  isOwn: boolean;
}

export interface KeywordAdsCoverageRow {
  campaignId: string;
  campaignName: string;
  adGroupId: string;
  adGroupName: string;
  matchType: string;
  status: string;
}

export interface KeywordHistoryData {
  keyword: {
    id: string;
    term: string;
    country: string;
    popularity: number | null;
    difficulty: number | null;
  };
  ownAppId: string | null;
  rankings: RankingEntry[];
  competitors?: KeywordCompetitorRow[];
  adsCoverage?: KeywordAdsCoverageRow[];
}

export interface Suggestion {
  id: string;
  type: string;
  locale: string;
  suggestedValue: string;
  currentValue: string | null;
  reasoning: string;
  confidenceScore: number | null;
  estimatedImpact: number | null;
  status: string;
  aiProvider: string;
  aiModel: string;
  keyword: string | null;
  createdAt: string;
  appliedAt: string | null;
}

export type TeamRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  teamId: string | null;
  teamRole: TeamRole | null;
  plan?: "pro" | "free";
  isDemo?: boolean;
  isFringeloTeam?: boolean;
  heardAboutUs?: string | null;
}

export type AppRole = "OWNER" | "EDITOR" | "VIEWER";

export interface TeamMember {
  id: string;
  userId: string;
  email: string;
  name: string | null;
  role: AppRole;
  invitedBy: string | null;
  createdAt: string;
}

export interface SettingsData {
  ascIssuerId: string;
  ascKeyId: string;
  ascPrivateKey: string;
  ascPrivateKeySet: boolean;
  ascAppId: string;
  ascBundleId: string;
  ascVendorNumber: string;
  ascAccountConnectRequestedAt: string | null;
  ascAutoConnectedAt: string | null;
  presetCopyright: string;
  reviewerFirstName: string;
  reviewerLastName: string;
  reviewerPhone: string;
  reviewerEmail: string;
  reviewerDemoAccountRequired: boolean;
  reviewerDemoUsername: string;
  reviewerDemoPassword: string;
}

export interface BillingPlan {
  price: number;
  currency: string;
  interval: "monthly" | "yearly";
}

export interface BillingSubscription {
  status: string;
  interval: "monthly" | "yearly" | null;
  cardBrand: string | null;
  cardLastFour: string | null;
  renewsAt: string | null;
  endsAt: string | null;
  trialEndsAt: string | null;
  customerPortalUrl: string | null;
  updatePaymentMethodUrl: string | null;
}

export interface BillingStatus {
  configured: boolean;
  plans: { monthly: BillingPlan; yearly: BillingPlan };
  subscription: BillingSubscription | null;
}

export interface GitHubStatus {
  connected: boolean;
  username: string | null;
  avatarUrl: string | null;
  connectedAt: string | null;
}

export interface AppleAdsAppMapping {
  id: string;
  bundleId: string;
  name: string;
  orgId: string | null;
  orgName: string | null;
}

export interface AppleAdsStatus {
  connected: boolean;
  connectedAt: string | null;
  apps: AppleAdsAppMapping[];
}

export interface RevenueCatStatus {
  connected: boolean;
  projectId: string | null;
  projectName: string | null;
  connectedAt: string | null;
}

export interface PostHogStatus {
  connected: boolean;
  host: string | null;
  organizationName: string | null;
  projectId: string | null;
  projectName: string | null;
  connectedAt: string | null;
}

export interface PostHogMilestoneDefinition {
  eventName: string;
  minCount: number;
  label: string;
  splitByVariant?: boolean;
}

export interface PostHogMilestoneCompletion extends PostHogMilestoneDefinition {
  completed: number;
}

export interface AppleAdsCampaignVariantBreakdown {
  key: string;
  label: string;
  totalInstalls: number;
  completed: number[];
  funnel: (number | null)[];
}

export interface AppleAdsCampaignMilestonesResponse {
  available: boolean;
  reason?: "no-app-mapped" | "no-revenuecat" | "no-posthog" | "no-milestones";
  totalInstalls: number;
  milestones: PostHogMilestoneCompletion[];
  variants?: AppleAdsCampaignVariantBreakdown[];
}

export interface AudienceFilterOption {
  value: string;
  count: number;
}

export interface AudienceFilterOptions {
  countries: AudienceFilterOption[];
  platforms: AudienceFilterOption[];
  appVersions: AudienceFilterOption[];
}

export interface ProductEngagementResponse {
  available: boolean;
  reason?: "no-posthog" | "no-revenuecat" | "no-milestones";
  totalUsers: number;
  filterOptions?: AudienceFilterOptions;
  milestones: PostHogMilestoneCompletion[];
  variants?: AppleAdsCampaignVariantBreakdown[];
  capped?: boolean;
  excludedFamilyShared?: number;
}

export interface PaywallTimingAnalysis {
  id: string;
  bundleId: string;
  name: string;
  anchorEvent: string;
  paywallSource: string | null;
  bucketBoundariesSeconds: number[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type OptimizationLogLane = string;

export interface OptimizationLogLaneConfig {
  id: string;
  bundleId: string;
  key: string;
  label: string;
  color: string;
  darkColor: string;
  darkText: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface OptimizationLogTrialCount {
  date: string;
  trials: number;
  lifetimes: number;
  subscriptions: number;
  newUsers: number;
  totalConv: number;
  adjustedConv: number;
}

export interface OptimizationLogEntry {
  id: string;
  bundleId: string;
  lane: OptimizationLogLane;
  label: string;
  notes: string | null;
  countries: string[];
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleAdsOrgOption {
  orgId: string;
  orgName: string;
}

export interface AppleAdsOrgsResponse {
  orgs: AppleAdsOrgOption[];
}

export interface AppleAdsAppOption {
  adamId: string;
  name: string;
  bundleId: string | null;
}

export interface AppleAdsAppsResponse {
  apps: AppleAdsAppOption[];
  storeAppsAvailable: boolean;
}

export interface AppleAdsNegativeKeyword {
  id: string;
  text: string;
  matchType: string;
  status: string | null;
}

export interface AppleAdsNegativesResponse {
  campaign: AppleAdsNegativeKeyword[];
  adGroups: { id: string; name: string; negatives: AppleAdsNegativeKeyword[] }[];
}

export interface ActivityLogEntry {
  id: string;
  source: "mcp" | "web" | "system";
  actor: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  summary: string;
  details: unknown;
  status: "success" | "error";
  error: string | null;
  createdAt: string;
}

export interface ActivityLogResponse {
  entries: ActivityLogEntry[];
  total: number;
}

export interface AppleAdsStats {
  spend: number;
  impressions: number;
  taps: number;
  installs: number;
  ttr: number | null;
  avgCpt: number | null;
  avgCpa: number | null;
  conversionRate: number | null;
}

export interface AppleAdsCampaign extends AppleAdsStats {
  id: string;
  name: string;
  status: string;
  servingStatus: string;
  dailyBudget: number | null;
  totalBudget: number | null;
  currency: string | null;
  countriesOrRegions: string[];
  startTime: string | null;
  endTime: string | null;
  /** Internal Marteso grouping (null = ungrouped). Only set by the campaigns overview endpoint. */
  groupId?: string | null;
}

export interface AppleAdsCampaignGroup {
  id: string;
  name: string;
  sortOrder: number;
}

export interface AppleAdsKeyword extends AppleAdsStats {
  id: string;
  adGroupId: string;
  text: string;
  matchType: string;
  status: string;
  bidAmount: number | null;
  currency: string | null;
}

export interface AppleAdsSearchTerm extends AppleAdsStats {
  searchTerm: string;
  searchTermSource: string | null;
  adGroupId: string;
  adGroupName: string | null;
  keywordId: string | null;
  keyword: string | null;
  matchType: string | null;
  /** True when Apple gave no term breakdown: row shows the keyword total instead. */
  keywordTotal: boolean;
}

export interface AppleAdsSearchTermsResponse {
  searchTerms: AppleAdsSearchTerm[];
}

export interface AppleAdsAdGroup extends AppleAdsStats {
  id: string;
  campaignId: string;
  name: string;
  status: string;
  servingStatus: string;
  defaultBidAmount: number | null;
  cpaGoal: number | null;
  currency: string | null;
  startTime: string | null;
  endTime: string | null;
  keywords: AppleAdsKeyword[];
  targetingDimensions: AppleAdsTargetingDimensionsWire | null;
}

export interface AppleAdsCampaignDetail {
  adGroups: AppleAdsAdGroup[];
}

export interface AppleAdsTargetingDimensionsWire {
  age: { included: { minAge: number; maxAge?: number }[] } | null;
  gender: { included: ("M" | "F")[] } | null;
  country: { included: string[] } | null;
  adminArea: { included: string[] } | null;
  locality: { included: string[] } | null;
  deviceClass: { included: ("IPAD" | "IPHONE")[] } | null;
  daypart: { userTime: { included: number[] } } | null;
  appDownloaders: { included: string[]; excluded: string[] } | null;
}

export interface AppleAdsTargetingDimensionsInput {
  age?: { minAge: number; maxAge?: number }[];
  gender?: ("M" | "F")[];
  country?: string[];
  adminArea?: string[];
  locality?: string[];
  deviceClass?: ("IPAD" | "IPHONE")[];
  daypart?: number[];
  appDownloadersIncluded?: string[];
  appDownloadersExcluded?: string[];
}

export interface AppleAdsAdGroupResource {
  id: string;
  name: string;
  status: string;
  defaultBidAmount: number | null;
  cpaGoal: number | null;
  currency: string | null;
  targetingDimensions: AppleAdsTargetingDimensionsWire | null;
}

export interface AppleAdsDailySpendResponse {
  days: { date: string; spend: number; impressions: number; taps: number; installs: number }[];
  startDate: string;
  endDate: string;
}

export interface AppleAdsDailyStats {
  date: string;
  spend: number;
  impressions: number;
  taps: number;
  installs: number;
}

export interface AppleAdsDailyStatsResponse {
  days: AppleAdsDailyStats[];
  startDate: string;
  endDate: string;
}

export interface AppleAdsCountryStats extends AppleAdsStats {
  countryOrRegion: string;
  trials: number;
  proceedsUsd: number;
}

export interface AppleAdsCountryBreakdownResponse {
  countries: AppleAdsCountryStats[];
  revenueAvailable: boolean;
  startDate: string;
  endDate: string;
}

export interface AppleAdsDeviceStats extends AppleAdsStats {
  deviceClass: string;
}

export interface AppleAdsDeviceBreakdownResponse {
  devices: AppleAdsDeviceStats[];
  startDate: string;
  endDate: string;
}

export interface AppleAdsRevenueTransaction {
  id: string;
  date: string;
  cohortDate: string | null;
  app: string;
  product: string;
  eventType: string;
  isTrial: boolean;
  isConvertedTrial: boolean;
  country: string | null;
  proceedsUsd: number;
  potentialProceedsUsd: number;
}

export interface AppleAdsRevenueBucket {
  proceedsUsd: number;
  transactions: AppleAdsRevenueTransaction[];
}

export interface AppleAdsCampaignRevenue {
  byCampaign: Record<string, AppleAdsRevenueBucket & { byKeyword: Record<string, AppleAdsRevenueBucket> }>;
}

export interface GoogleAdsStatus {
  connected: boolean;
  customerId: string | null;
  connectedAt: string | null;
  oauthAvailable: boolean;
  oauthRedirectUri: string;
}

export interface GoogleAdsStats {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number | null;
  avgCpc: number | null;
  costPerConversion: number | null;
  conversionRate: number | null;
}

export interface GoogleAdsCampaignAppleTotals {
  downloads: number;
  trials: number;
  purchases: number;
  proceedsUsd: number;
}

export interface GoogleAdsCampaign extends GoogleAdsStats {
  id: string;
  name: string;
  status: string;
  dailyBudget: number | null;
  currency: string | null;
  apple?: GoogleAdsCampaignAppleTotals | null;
}

export interface GoogleAdsCampaignBidding {
  strategy: string | null;
  cpcBidCeiling: number | null;
  targetCpa: number | null;
  targetRoasPercent: number | null;
}

export interface GoogleAdsKeyword extends GoogleAdsStats {
  id: string;
  adGroupId: string;
  text: string;
  matchType: string;
  status: string;
  cpcBid: number | null;
  currency: string | null;
}

export interface GoogleAdsSearchTerm extends GoogleAdsStats {
  searchTerm: string;
  status: string;
  adGroupId: string;
  adGroupName: string | null;
  keywordText: string | null;
  matchType: string | null;
}

export interface GoogleAdsSearchTermsResponse {
  searchTerms: GoogleAdsSearchTerm[];
}

export interface GoogleAdsAdGroup extends GoogleAdsStats {
  id: string;
  campaignId: string;
  name: string;
  status: string;
  defaultCpcBid: number | null;
  currency: string | null;
  keywords: GoogleAdsKeyword[];
}

export interface GoogleAdsCampaignDetail {
  adGroups: GoogleAdsAdGroup[];
}

export interface GoogleAdsDailySpendResponse {
  days: { date: string; spend: number; impressions: number; clicks: number; conversions: number }[];
  startDate: string;
  endDate: string;
}

export interface GoogleAdsDailyStats {
  date: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  installs: number;
}

export interface GoogleAdsDailyStatsResponse {
  days: GoogleAdsDailyStats[];
  startDate: string;
  endDate: string;
}

export interface GoogleAdsCountryStats extends GoogleAdsStats {
  countryOrRegion: string;
  countryName: string | null;
  installs?: number | null;
  trials?: number | null;
  proceedsUsd?: number | null;
}

export interface GoogleAdsCountryBreakdownResponse {
  countries: GoogleAdsCountryStats[];
  revenueAvailable?: boolean;
  startDate: string;
  endDate: string;
}

export interface GoogleAdsNegativeKeyword {
  id: string;
  text: string;
  matchType: string;
  status: string;
}

export interface GoogleAdsNegativesResponse {
  campaign: GoogleAdsNegativeKeyword[];
  adGroups: { id: string; name: string; negatives: GoogleAdsNegativeKeyword[] }[];
}

export interface GoogleAdsAppleRevenueDay {
  date: string;
  downloads: number;
  purchases: number;
  trials: number;
  proceedsUsd: number;
}

export interface GoogleAdsAppleRevenueResponse {
  mapped: boolean;
  app?: { id: string; bundleId: string; displayName: string | null; name: string };
  ctToken?: string;
  totals?: { downloads: number; purchases: number; trials: number; proceedsUsd: number };
  days?: GoogleAdsAppleRevenueDay[];
  /** Central app-level avg paid proceeds (90d RevenueCat), used when the campaign has no conversions yet. */
  avgTrialValueUsd?: number;
}

export interface GoogleAdsCampaignMapping {
  id: string;
  name: string;
  status: string;
  mapping: { appId: string; appName: string; ctToken: string } | null;
}

export interface GoogleAdsCampaignMappingsResponse {
  campaigns: GoogleAdsCampaignMapping[];
}

export interface GitHubRepo {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
}

export type Framework = "capacitor" | "native";

export interface AppRepoLink {
  linked: boolean;
  repoFullName: string | null;
  repoOwner: string | null;
  repoName: string | null;
  iosDir: string | null;
  framework: Framework | null;
  branch: string | null;
}

export interface RepoBranch {
  name: string;
  isDefault: boolean;
}

export interface BuildJob {
  id: string;
  appId: string;
  branch: string | null;
  commitSha: string | null;
  status: string;
  logs: string[];
  errors: string[];
  errorSummary: string | null;
  ipaPath: string | null;
  version: string | null;
  buildNumber: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ScreenshotJob {
  id: string;
  appId: string;
  commitSha: string;
  commitMessage: string | null;
  branch: string | null;
  pusher: string | null;
  status: string;
  logs: string[];
  error: string | null;
  screenshotUrls: string[];
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface SchedulerStatus {
  running: boolean;
  jobCount: number;
}

export interface McpConfig {
  mcpEnabled: boolean;
}

export interface OAuthClient {
  id: string;
  clientId: string;
  name: string;
  redirectUris: string[];
  userId: string | null;
  createdAt: string;
}

export interface VersionSummary {
  versionId: string;
  versionString: string;
  appStoreState: string;
  platform: string;
  isEditable: boolean;
}

export interface VersionLocalization {
  locale: string;
  appInfoLocalizationId: string | null;
  versionLocalizationId: string | null;
  name: string;
  subtitle: string;
  description: string;
  keywords: string;
  whatsNew: string;
  promotionalText: string;
  supportUrl?: string;
  privacyPolicyUrl?: string;
  marketingUrl?: string;
}

export interface VersionLocalizationSummary {
  locale: string;
  appInfoLocalizationId: string | null;
  versionLocalizationId: string | null;
  isComplete: boolean;
  isOptimal: boolean;
  // Human-readable reasons the locale is yellow (non-optimal) or gray (incomplete); empty when green.
  qualityReasons: string[];
}

export interface VersionsData {
  appId: string;
  appName: string;
  bundleId: string;
  primaryLocale?: string | null;
  versionId: string | null;
  versionString: string | null;
  appStoreState: string | null;
  isEditable: boolean;
  copyright: string;
  ageRating?: string;
  reviewerFirstName?: string;
  reviewerLastName?: string;
  reviewerPhone?: string;
  reviewerEmail?: string;
  reviewerDemoAccountRequired?: boolean;
  reviewerDemoUsername?: string;
  reviewerDemoPassword?: string;
  reviewDetailId?: string | null;
  translatingLocales?: string[];
  localizationSummaries: VersionLocalizationSummary[];
  localizations: VersionLocalization[];
}

export interface ProductPageVersion {
  id: string;
  version: string | null;
  state: string | null;
  deepLink: string | null;
  isEditable: boolean;
}

export interface ProductPage {
  id: string;
  name: string;
  url: string | null;
  visible: boolean | null;
  versions: ProductPageVersion[];
}

export interface ProductPageLocalization {
  id: string;
  locale: string;
  promotionalText: string;
}

export interface ProductPageScreenshot {
  id: string;
  displayType: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
}

export interface CompetitorReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  author: string | null;
  territory: string | null;
  reviewedAt: string;
}

export interface CompetitorReviewSummary {
  id: string;
  reviewCount: number;
  averageRating: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  topThemes: string[];
  sentiment: string | null;
  createdAt: string;
}

export interface MetadataChange {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  detectedAt: string;
}

export interface CompetitorKeywordRanking {
  keyword: string;
  keywordId: string;
  popularity: number | null;
  competitorRank: number | null;
  ourRank: number | null;
}

export interface CompetitorDetail {
  id: string;
  bundleId: string;
  name: string;
  trackId: string | null;
  country: string;
  title: string | null;
  subtitle: string | null;
  description: string | null;
  rating: number | null;
  ratingsCount: number | null;
  iconUrl: string | null;
  version: string | null;
  developerName: string | null;
  category: string | null;
  screenshotUrls: string[];
  languages: string[];
  reviews: CompetitorReview[];
  reviewSummary: CompetitorReviewSummary | null;
  metadataChanges: MetadataChange[];
  keywordRankings: CompetitorKeywordRanking[];
  untrackedKeywords?: string[];
  inAppPurchases?: CompetitorInAppPurchase[];
}

export interface CompetitorInAppPurchase {
  id: string;
  name: string;
  price: string | null;
  kind: string;
}

export interface SubscriptionItem {
  id: string;
  name: string;
  productId: string;
  familySharable: boolean;
  state: string;
  subscriptionPeriod: string | null;
  reviewNote: string | null;
  groupLevel: number | null;
}

export interface SubscriptionGroup {
  id: string;
  referenceName: string;
  subscriptions: SubscriptionItem[];
}

export interface SubscriptionGroupLocalization {
  id: string;
  locale: string;
  name: string;
  customAppName: string | null;
  state: string;
}

export interface SubscriptionLocalization {
  id: string;
  locale: string;
  name: string;
  description: string;
  state: string;
}

export interface SubscriptionPricePoint {
  id: string;
  customerPrice: string | null;
  proceeds: string | null;
  territory: string | null;
  currency: string | null;
}

export interface SubscriptionPrice {
  id: string;
  territory: string | null;
  currency: string | null;
  customerPrice: string | null;
  proceeds: string | null;
  proceedsUsd: string | null;
  pricePointId: string | null;
  startDate: string | null;
  preserved: boolean;
}

export interface SubscriptionReviewScreenshot {
  id: string;
  fileName: string | null;
  fileSize: number | null;
  assetDeliveryState: { state: string } | null;
  imageUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface SubscriptionIntroductoryOffer {
  id: string;
  offerMode: string;
  duration: string;
  numberOfPeriods: number;
  territory: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface SubscriptionRetentionOffer {
  id: string;
  referenceName: string;
  offerId: string;
  duration: string;
  offerMode: string;
  periodCount: number;
  customerEligibilityPaidSubscriptionDurationInMonths: number;
  customerEligibilityWaitBetweenOffersInMonths: number | null;
  targetSubscriptionPlanType: string | null;
  priceIds: string[];
}

export interface SubscriptionRetentionMessage {
  id: string;
  referenceName: string;
}

export interface RetentionOfferPrice {
  id: string;
  territory: string | null;
  currency: string | null;
  customerPrice: string | null;
  proceeds: string | null;
  pricePointId: string | null;
}

export interface AppDataUsage {
  id: string;
  categoryId: string | null;
  purposeId: string | null;
  dataProtectionId: string | null;
  attributes: Record<string, unknown>;
}

export interface AppDataUsageCategory {
  id: string;
  groupingId: string | null;
}

export interface DataUsagePublishState {
  published: boolean;
  lastPublished: string | null;
  lastPublishedBy: string | null;
}

export interface ReviewAttachment {
  id: string;
  fileName: string | null;
  fileSize: number | null;
  assetDeliveryState: string | null;
}

export interface SubscriptionWinBackOffer {
  id: string;
  referenceName: string;
  offerId: string;
  duration: string;
  offerMode: string;
  periodCount: number;
  customerEligibilityPaidSubscriptionDurationInMonths: number;
  customerEligibilityTimeSinceLastSubscribedMinMonths: number | null;
  customerEligibilityTimeSinceLastSubscribedMaxMonths: number | null;
  customerEligibilityWaitBetweenOffersInMonths: number | null;
  targetSubscriptionPlanType: string | null;
  startDate: string | null;
  endDate: string | null;
  priority: string | null;
  promotionIntent: string | null;
  priceIds: string[];
}

export interface ProductItem {
  id: string;
  name: string;
  productId: string;
  inAppPurchaseType: string;
  state: string;
  reviewNote: string | null;
}

export interface ProductLocalization {
  id: string;
  locale: string;
  name: string;
  description: string;
}

export interface ProductPricePoint {
  id: string;
  customerPrice: string | null;
  proceeds: string | null;
  territory: string | null;
  currency: string | null;
}

export interface ProductPrice {
  id: string;
  territory: string | null;
  currency: string | null;
  customerPrice: string | null;
  proceeds: string | null;
  startDate: string | null;
  pricePointId: string | null;
}

export interface SmartPriceRow {
  territory: string;
  currency: string | null;
  multiplier: number;
  currentPricePointId: string | null;
  currentPrice: string | null;
  suggestedPricePointId: string;
  suggestedPrice: string | null;
  suggestedProceeds: string | null;
  changed: boolean;
}
