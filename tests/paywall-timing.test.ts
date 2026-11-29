import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildBucketDefs,
  bucketKeyFor,
  buildUserOutcomes,
  DEFAULT_BUCKET_BOUNDARIES_SECONDS,
  latestSubscriptionByUser,
  summarizeBuckets,
  trialCancelled,
  type UserOutcome,
} from "../src/services/paywall-timing";

describe("buildBucketDefs / bucketKeyFor", () => {
  const defaultBuckets = buildBucketDefs(DEFAULT_BUCKET_BOUNDARIES_SECONDS);

  it("buckets seconds against the default boundaries", () => {
    assert.equal(bucketKeyFor(defaultBuckets, null), "none");
    assert.equal(bucketKeyFor(defaultBuckets, 0), "b0");
    assert.equal(bucketKeyFor(defaultBuckets, 59), "b0");
    assert.equal(bucketKeyFor(defaultBuckets, 60), "b1");
    assert.equal(bucketKeyFor(defaultBuckets, 299), "b1");
    assert.equal(bucketKeyFor(defaultBuckets, 300), "b2");
    assert.equal(bucketKeyFor(defaultBuckets, 3599), "b3");
    assert.equal(bucketKeyFor(defaultBuckets, 3600), "b4");
    assert.equal(bucketKeyFor(defaultBuckets, 99999), "b4");
  });

  it("builds human-readable labels from arbitrary boundaries", () => {
    const buckets = buildBucketDefs([120, 600]);

    assert.deepEqual(
      buckets.map((b) => b.label),
      ["under 2m", "2m–10m", "over 10m"],
    );
  });

  it("sorts and dedupes unsorted/duplicate boundaries", () => {
    const buckets = buildBucketDefs([600, 120, 120]);

    assert.deepEqual(
      buckets.map((b) => b.maxSeconds),
      [120, 600, null],
    );
  });
});

describe("trialCancelled", () => {
  const now = new Date("2026-11-22T00:00:00Z");
  const old = new Date("2026-10-01T00:00:00Z");
  const recent = new Date("2026-11-20T00:00:00Z");

  it("falls back to the maturity window when RevenueCat has no subscription record", () => {
    assert.equal(
      trialCancelled({ trialStarted: true, converted: false, trialStartAt: old, subscription: null }, now),
      true,
    );
    assert.equal(
      trialCancelled({ trialStarted: true, converted: false, trialStartAt: recent, subscription: null }, now),
      false,
    );
  });

  it("does not count converted trials even if RevenueCat says will_not_renew", () => {
    assert.equal(
      trialCancelled(
        {
          trialStarted: true,
          converted: true,
          trialStartAt: old,
          subscription: { autoRenewalStatus: "will_not_renew", givesAccess: true, currentPeriodEndsAt: null, endsAt: null },
        },
        now,
      ),
      false,
    );
  });

  it("ignores users without trials", () => {
    assert.equal(
      trialCancelled({ trialStarted: false, converted: false, trialStartAt: null, subscription: null }, now),
      false,
    );
  });

  it("counts a trial as cancelled as soon as RevenueCat reports will_not_renew, even mid-trial", () => {
    assert.equal(
      trialCancelled(
        {
          trialStarted: true,
          converted: false,
          trialStartAt: recent,
          subscription: { autoRenewalStatus: "will_not_renew", givesAccess: true, currentPeriodEndsAt: null, endsAt: null },
        },
        now,
      ),
      true,
    );
  });

  it("does not count a still-open trial set to renew, no matter how old", () => {
    assert.equal(
      trialCancelled(
        {
          trialStarted: true,
          converted: false,
          trialStartAt: old,
          subscription: {
            autoRenewalStatus: "will_renew",
            givesAccess: true,
            currentPeriodEndsAt: new Date("2026-12-01T00:00:00Z"),
            endsAt: null,
          },
        },
        now,
      ),
      false,
    );
  });

  it("counts a trial whose period has lapsed without access as cancelled", () => {
    assert.equal(
      trialCancelled(
        {
          trialStarted: true,
          converted: false,
          trialStartAt: old,
          subscription: {
            autoRenewalStatus: null,
            givesAccess: false,
            currentPeriodEndsAt: new Date("2026-11-01T00:00:00Z"),
            endsAt: null,
          },
        },
        now,
      ),
      true,
    );
  });
});

describe("buildUserOutcomes anchor", () => {
  it("skips users without an anchor event", () => {
    const firstSeen = new Date("2026-11-20T10:00:00Z");
    const [only] = buildUserOutcomes(
      new Map([
        ["a", firstSeen],
        ["b", null],
      ]),
      new Map(),
      new Map(),
    );

    assert.equal(only.distinctId, "a");
  });
});

describe("summarizeBuckets", () => {
  const now = new Date("2026-11-22T00:00:00Z");
  const old = new Date("2026-10-01T00:00:00Z");
  const outcomes: UserOutcome[] = [
    { distinctId: "a", secondsToPaywall: 30, trialStarted: true, converted: true, trialStartAt: old, subscription: null },
    { distinctId: "b", secondsToPaywall: 120, trialStarted: true, converted: false, trialStartAt: old, subscription: null },
    { distinctId: "c", secondsToPaywall: 45, trialStarted: false, converted: false, trialStartAt: null, subscription: null },
  ];

  it("aggregates per bucket with conversion and cancel rates", () => {
    const rows = summarizeBuckets(buildBucketDefs(DEFAULT_BUCKET_BOUNDARIES_SECONDS), outcomes, now);
    const byKey = new Map(rows.map((r) => [r.key, r]));

    assert.equal(byKey.get("b0")?.users, 2);
    assert.equal(byKey.get("b0")?.subscribed, 1);
    assert.equal(byKey.get("b0")?.conversionRate, 0.5);
    assert.equal(byKey.get("b0")?.trialsStarted, 1);
    assert.equal(byKey.get("b0")?.cancelled, 0);
    assert.equal(byKey.get("b1")?.users, 1);
    assert.equal(byKey.get("b1")?.cancelled, 1);
    assert.equal(byKey.get("b1")?.cancelRate, 1);
    assert.ok(!byKey.has("b2"));
  });

  it("splits conversions into direct subs vs trial conversions, and adjusts for cancelled trials", () => {
    const mixedOutcomes: UserOutcome[] = [
      { distinctId: "a", secondsToPaywall: 10, trialStarted: true, converted: true, trialStartAt: old, subscription: null },
      { distinctId: "b", secondsToPaywall: 20, trialStarted: false, converted: true, trialStartAt: null, subscription: null },
      { distinctId: "c", secondsToPaywall: 30, trialStarted: false, converted: false, trialStartAt: null, subscription: null },
      { distinctId: "d", secondsToPaywall: 90, trialStarted: true, converted: false, trialStartAt: old, subscription: null },
    ];

    const rows = summarizeBuckets(buildBucketDefs(DEFAULT_BUCKET_BOUNDARIES_SECONDS), mixedOutcomes, now);
    const byKey = new Map(rows.map((r) => [r.key, r]));

    const underAMinute = byKey.get("b0")!;

    assert.equal(underAMinute.users, 3);
    assert.equal(underAMinute.subscribed, 2);
    assert.equal(underAMinute.directSubs, 1);
    assert.equal(underAMinute.trialConversions, 1);
    assert.equal(underAMinute.cancelled, 0);
    assert.equal(underAMinute.adjustedConversionRate, 2 / 3);

    const oneToFiveMinutes = byKey.get("b1")!;

    assert.equal(oneToFiveMinutes.users, 1);
    assert.equal(oneToFiveMinutes.subscribed, 0);
    assert.equal(oneToFiveMinutes.cancelled, 1);
    assert.equal(oneToFiveMinutes.adjustedConversionRate, 0);
  });

  it("computes adjusted conversion as (trials − cancelled + direct subs) / users, never negative", () => {
    const outcomesWithMoreCancellationsThanConversions: UserOutcome[] = [
      { distinctId: "a", secondsToPaywall: 10, trialStarted: true, converted: true, trialStartAt: old, subscription: null },
      { distinctId: "b", secondsToPaywall: 10, trialStarted: true, converted: false, trialStartAt: old, subscription: null },
      { distinctId: "c", secondsToPaywall: 10, trialStarted: true, converted: false, trialStartAt: old, subscription: null },
      { distinctId: "d", secondsToPaywall: 10, trialStarted: true, converted: false, trialStartAt: old, subscription: null },
      { distinctId: "e", secondsToPaywall: 10, trialStarted: false, converted: false, trialStartAt: null, subscription: null },
    ];

    const rows = summarizeBuckets(buildBucketDefs(DEFAULT_BUCKET_BOUNDARIES_SECONDS), outcomesWithMoreCancellationsThanConversions, now);
    const row = rows.find((r) => r.key === "b0")!;

    assert.equal(row.users, 5);
    assert.equal(row.trialsStarted, 4);
    assert.equal(row.directSubs, 0);
    assert.equal(row.cancelled, 3);
    assert.equal(row.conversionRate, (4 + 0) / 5);
    assert.equal(row.adjustedConversionRate, (4 - 3 + 0) / 5);
  });

  it("computes total conversion as (trials + direct subs) / users, regardless of whether the trials have paid yet", () => {
    const outcomesWithPendingTrials: UserOutcome[] = [
      { distinctId: "a", secondsToPaywall: 10, trialStarted: true, converted: false, trialStartAt: now, subscription: null },
      { distinctId: "b", secondsToPaywall: 10, trialStarted: true, converted: false, trialStartAt: now, subscription: null },
      { distinctId: "c", secondsToPaywall: 10, trialStarted: false, converted: true, trialStartAt: null, subscription: null },
      { distinctId: "d", secondsToPaywall: 10, trialStarted: false, converted: false, trialStartAt: null, subscription: null },
    ];

    const rows = summarizeBuckets(buildBucketDefs(DEFAULT_BUCKET_BOUNDARIES_SECONDS), outcomesWithPendingTrials, now);
    const row = rows.find((r) => r.key === "b0")!;

    assert.equal(row.users, 4);
    assert.equal(row.trialsStarted, 2);
    assert.equal(row.directSubs, 1);
    assert.equal(row.subscribed, 1);
    assert.equal(row.conversionRate, (2 + 1) / 4);
  });
});

describe("buildUserOutcomes", () => {
  it("maps first seen, paywall delay and transactions", () => {
    const firstSeen = new Date("2026-11-20T10:00:00Z");
    const paywall = new Date("2026-11-20T10:04:00Z");
    const txDate = new Date("2026-11-20T10:05:00Z");

    const [outcome] = buildUserOutcomes(
      new Map([["a", firstSeen]]),
      new Map([["a", paywall]]),
      new Map([
        ["a", [{ customerId: "a", eventType: "INITIAL_PURCHASE", periodType: "TRIAL", proceedsUsd: 0, isTrialConversion: false, occurredAt: txDate }]],
      ]),
    );

    assert.equal(outcome.secondsToPaywall, 240);
    assert.equal(outcome.trialStarted, true);
    assert.equal(outcome.converted, false);
    assert.deepEqual(outcome.trialStartAt, txDate);
  });

  it("marks direct purchases as converted without trial", () => {
    const firstSeen = new Date("2026-11-20T10:00:00Z");

    const [outcome] = buildUserOutcomes(
      new Map([["a", firstSeen]]),
      new Map(),
      new Map([
        ["a", [{ customerId: "a", eventType: "INITIAL_PURCHASE", periodType: "NORMAL", proceedsUsd: 9, isTrialConversion: false, occurredAt: firstSeen }]],
      ]),
    );

    assert.equal(outcome.converted, true);
    assert.equal(outcome.trialStarted, false);
  });

  it("attaches the matching RevenueCat subscription status by customer id", () => {
    const firstSeen = new Date("2026-11-20T10:00:00Z");

    const [outcome] = buildUserOutcomes(
      new Map([["a", firstSeen]]),
      new Map(),
      new Map(),
      new Map([["a", { autoRenewalStatus: "will_renew", givesAccess: true, currentPeriodEndsAt: null, endsAt: null }]]),
    );

    assert.deepEqual(outcome.subscription, {
      autoRenewalStatus: "will_renew",
      givesAccess: true,
      currentPeriodEndsAt: null,
      endsAt: null,
    });
  });
});

describe("latestSubscriptionByUser", () => {
  it("keeps only the most recently started subscription per customer", () => {
    const byUser = latestSubscriptionByUser([
      {
        customerId: "a",
        autoRenewalStatus: "will_not_renew",
        givesAccess: true,
        currentPeriodEndsAt: null,
        endsAt: null,
        startsAt: new Date("2026-01-01T00:00:00Z"),
      },
      {
        customerId: "a",
        autoRenewalStatus: "will_renew",
        givesAccess: true,
        currentPeriodEndsAt: null,
        endsAt: null,
        startsAt: new Date("2026-06-01T00:00:00Z"),
      },
    ]);

    assert.equal(byUser.get("a")?.autoRenewalStatus, "will_renew");
  });
});
