/* eslint-disable */
// Generated from expenses/src by `yarn build:integration`. Do not edit.
import { AsyncLocalStorage } from "node:async_hooks";
// \0rolldown/runtime.js
var __esmMin = (fn, res, err) => () => {
	if (err) throw err[0];
	try {
		return fn && (res = fn(fn = 0)), res;
	} catch (e) {
		throw err = [e], e;
	}
};
// src/data/providers/supabase/household.ts
var mapAggregateRows, mapMemberAggregateRows, loadHousehold, listHouseholdActivity, listFamilyCategoryTotals, listFamilyCategoryMemberTotals, listFamilyCategoryDailyTotals, listFamilyIncomeTotals, listFamilyIncomeMemberTotals;
var init_household = __esmMin((() => {
	mapAggregateRows = (rows) => rows.map((row) => ({
		category_id: String(row.category_id),
		month: String(row.month),
		total: Number(row.total) || 0
	}));
	mapMemberAggregateRows = (rows) => rows.map((row) => ({
		category_id: String(row.category_id),
		month: String(row.month),
		user_id: String(row.user_id),
		total: Number(row.total) || 0
	})).filter((row) => row.total > 0 && row.month.length === 7);
	loadHousehold = async (supabase, fetchAllRows, userId) => {
		if (!userId) return {
			success: true,
			data: null
		};
		const { data: membership, error: memErr } = await supabase.from("household_members").select("household_id, role").eq("user_id", userId).maybeSingle();
		if (memErr) return {
			success: false,
			error: new Error(memErr.message)
		};
		if (!membership) return {
			success: true,
			data: null
		};
		const hid = membership.household_id;
		const myRole = membership.role;
		const { data: house, error: hErr } = await supabase.from("households").select("*").eq("id", hid).single();
		if (hErr || !house) return {
			success: false,
			error: new Error(hErr?.message || "Household not found")
		};
		const [{ data: membersRpc, error: membersRpcErr }, { data: invites }, { data: cats }, goalsRes, activityRes] = await Promise.all([
			supabase.rpc("household_members_with_email", { p_household_id: hid }),
			supabase.from("household_invites").select("id, email, status, invited_by, created_at, expires_at").eq("household_id", hid).eq("status", "pending").order("created_at", { ascending: false }),
			supabase.from("household_shared_categories").select("category_id").eq("household_id", hid),
			supabase.from("household_category_goals").select("category_id, monthly_limit, updated_at").eq("household_id", hid),
			supabase.from("household_activity").select("id, event_type, actor_id, payload, created_at").eq("household_id", hid).order("created_at", { ascending: false }).limit(30)
		]);
		const goals = goalsRes.error ? null : goalsRes.data;
		const activity = activityRes.error ? null : activityRes.data;
		let memberRows = Array.isArray(membersRpc) ? membersRpc : [];
		if (membersRpcErr || !memberRows.length) {
			let membersQuery = await supabase.from("household_members").select("user_id, role, joined_at, display_name").eq("household_id", hid);
			if (membersQuery.error) membersQuery = await supabase.from("household_members").select("user_id, role, joined_at").eq("household_id", hid);
			memberRows = (membersQuery.data || []).map((m) => ({
				user_id: String(m.user_id),
				role: String(m.role),
				joined_at: m.joined_at,
				email: null,
				display_name: m.display_name ? String(m.display_name) : null
			}));
		}
		return {
			success: true,
			data: {
				id: String(house.id),
				name: house.name || "Family",
				created_by: String(house.created_by),
				my_role: myRole,
				members: memberRows.map((m) => ({
					user_id: String(m.user_id),
					role: m.role,
					joined_at: m.joined_at,
					email: m.email ? String(m.email).trim().toLowerCase() : void 0,
					display_name: m.display_name ? String(m.display_name).trim() : void 0
				})),
				invites: (invites || []).map((i) => ({
					id: String(i.id),
					email: String(i.email),
					status: i.status,
					invited_by: String(i.invited_by),
					created_at: i.created_at,
					expires_at: i.expires_at
				})),
				shared_categories: (cats || []).map((c) => String(c.category_id)),
				goals: (goals || []).map((g) => ({
					category_id: String(g.category_id),
					monthly_limit: Number(g.monthly_limit) || 0,
					updated_at: g.updated_at
				})),
				activity: (activity || []).map((a) => ({
					id: String(a.id),
					event_type: String(a.event_type),
					actor_id: a.actor_id ? String(a.actor_id) : null,
					payload: a.payload || {},
					created_at: String(a.created_at)
				}))
			}
		};
	};
	listHouseholdActivity = async (supabase) => {
		const hid = (await supabase.rpc("my_household_id")).data;
		if (!hid) return {
			success: true,
			data: []
		};
		const { data, error } = await supabase.from("household_activity").select("id, event_type, actor_id, payload, created_at").eq("household_id", hid).order("created_at", { ascending: false }).limit(30);
		if (error) return {
			success: false,
			error: new Error(error.message)
		};
		return {
			success: true,
			data: (data || []).map((a) => ({
				id: String(a.id),
				event_type: String(a.event_type),
				actor_id: a.actor_id ? String(a.actor_id) : null,
				payload: a.payload || {},
				created_at: String(a.created_at)
			}))
		};
	};
	listFamilyCategoryTotals = async (supabase) => {
		const { data, error } = await supabase.rpc("family_shared_category_totals");
		if (error) return {
			success: false,
			error: new Error(error.message)
		};
		return {
			success: true,
			data: mapAggregateRows(data || [])
		};
	};
	listFamilyCategoryMemberTotals = async (supabase) => {
		const { data, error } = await supabase.rpc("family_shared_category_member_totals");
		if (error) return {
			success: false,
			error: new Error(error.message)
		};
		return {
			success: true,
			data: mapMemberAggregateRows(data || [])
		};
	};
	listFamilyCategoryDailyTotals = async (supabase, month) => {
		if (!month || month.length !== 7) return {
			success: true,
			data: []
		};
		const { data, error } = await supabase.rpc("family_shared_category_daily_totals", { p_month: month });
		if (error) return {
			success: false,
			error: new Error(error.message)
		};
		const raw = data || [];
		const mapped = raw.map((row) => ({
			category_id: String(row.category_id ?? ""),
			day: String(row.day ?? "").slice(0, 10),
			user_id: String(row.user_id ?? row.userId ?? "").trim(),
			total: Number(row.total) || 0
		})).filter((row) => row.total > 0 && row.day.length === 10 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.user_id));
		if (raw.length > 0 && mapped.length === 0) return {
			success: false,
			error: /* @__PURE__ */ new Error("family_shared_category_daily_totals missing user_id — apply migration 20260328137100")
		};
		return {
			success: true,
			data: mapped
		};
	};
	listFamilyIncomeTotals = async (supabase) => {
		const { data, error } = await supabase.rpc("family_shared_income_totals");
		if (error) return {
			success: false,
			error: new Error(error.message)
		};
		return {
			success: true,
			data: mapAggregateRows(data || [])
		};
	};
	listFamilyIncomeMemberTotals = async (supabase) => {
		const { data, error } = await supabase.rpc("family_shared_income_member_totals");
		if (error) return {
			success: false,
			error: new Error(error.message)
		};
		return {
			success: true,
			data: mapMemberAggregateRows(data || [])
		};
	};
}));
// src/integrations/server/fetchAllRows.ts
var PAGE_SIZE, fetchAllRows;
var init_fetchAllRows = __esmMin((() => {
	PAGE_SIZE = 1e3;
	/** PostgREST caps one response at 1000 rows, so read until a short page. */
	fetchAllRows = async (build) => {
		const all = [];
		for (let from = 0;; from += PAGE_SIZE) {
			const { data, error } = await build(from, from + PAGE_SIZE - 1);
			if (error) return {
				data: all,
				error
			};
			all.push(...data || []);
			if ((data || []).length < PAGE_SIZE) return {
				data: all,
				error: null
			};
		}
	};
}));
// src/integrations/server/requestScope.ts
/**
* Per-request state for the server build of the assistant tools.
* In the browser the session, tag catalog and data provider are module globals;
* on a server they must belong to one request, or users would share data.
*/
var storage, runInScope, currentScope;
var init_requestScope = __esmMin((() => {
	storage = new AsyncLocalStorage();
	runInScope = (scope, fn) => storage.run(scope, fn);
	/** Throws outside a request, so a missing scope can never fall back to shared state. */
	currentScope = () => {
		const scope = storage.getStore();
		if (!scope) throw new Error("Assistant tools were called outside a request");
		return scope;
	};
}));
// src/integrations/server/data.ts
var required, loadFamilyData, family, getDataProviderKind, getHouseholdCached, provider, getDataProvider;
var init_data$1 = __esmMin((() => {
	init_household();
	init_fetchAllRows();
	init_requestScope();
	required = (result) => {
		if (!result.success) throw new Error("Family data could not be loaded");
		return result;
	};
	loadFamilyData = async (supabase, uid) => {
		const house = required(await loadHousehold(supabase, fetchAllRows, uid));
		if (!house.data) return null;
		const [shared, goals] = await Promise.all([supabase.from("household_shared_categories").select("category_id").eq("household_id", house.data.id), supabase.from("household_category_goals").select("category_id, monthly_limit, updated_at").eq("household_id", house.data.id)]);
		if (shared.error || goals.error || shared.data.length !== house.data.shared_categories.length || goals.data.length !== (house.data.goals || []).length) throw new Error("Family data could not be loaded");
		const [activity, totals, memberTotals, income, incomeMembers] = await Promise.all([
			listHouseholdActivity(supabase).then(required),
			listFamilyCategoryTotals(supabase).then(required),
			listFamilyCategoryMemberTotals(supabase).then(required),
			listFamilyIncomeTotals(supabase).then(required),
			listFamilyIncomeMemberTotals(supabase).then(required)
		]);
		return {
			house,
			activity,
			totals,
			memberTotals,
			income,
			incomeMembers
		};
	};
	family = () => {
		const data = currentScope().family;
		if (!data) throw new Error("Family data was not loaded for this request");
		return data;
	};
	getDataProviderKind = () => "supabase";
	getHouseholdCached = async () => family().house;
	provider = {
		configure: () => void 0,
		listHouseholdActivity: async () => family().activity,
		listFamilyCategoryTotals: async () => family().totals,
		listFamilyCategoryMemberTotals: async () => family().memberTotals,
		listFamilyIncomeTotals: async () => family().income,
		listFamilyIncomeMemberTotals: async () => family().incomeMembers,
		listFamilyCategoryDailyTotals: (month) => listFamilyCategoryDailyTotals(currentScope().supabase, month)
	};
	getDataProvider = () => provider;
}));
// src/integrations/server/authStorage.ts
var getStoredToken;
var init_authStorage = __esmMin((() => {
	/** Server replacement for `shared/utils/authStorage` (see vite.integration.config.mts). */
	getStoredToken = () => null;
}));
// src/integrations/server/encryptionState.ts
var getSession, getEncryptionSnapshot;
var init_encryptionState = __esmMin((() => {
	init_requestScope();
	/** The Supabase client already carries the user's token, so tools only need a non-empty value. */
	getSession = () => ({
		uid: currentScope().uid,
		token: "scoped"
	});
	/** Encrypted accounts are rejected before any tool runs. */
	getEncryptionSnapshot = () => ({ status: "off" });
}));
// src/ai/config.ts
var AI_LIMITS;
var init_config = __esmMin((() => {
	AI_LIMITS = {
		/** Safety cap per step; includes thinking tokens. Actual usage is much lower. */
		chatMaxOutputTokens: 4096,
		/** Tool-call rounds per question before the model is forced to answer. */
		maxToolRounds: 5,
		/** Past user+model turns kept in the request (older ones are dropped). */
		maxHistoryTurns: 8,
		/** After this long without a finished request, the chat offers a smaller model. */
		slowRequestMs: 5e3,
		/**
		* Soft timeout for the non-final provider. On expiry the cascade moves on.
		* The last provider has no soft timeout.
		*/
		providerFailoverMs: 25e3,
		toolRowsDefault: 50,
		toolRowsMax: 300,
		toolGroupsDefault: 60,
		toolGroupsMax: 200,
		summaryTopDescriptions: 30
	};
}));
// src/features/goals/model.ts
var defaultEmergencyFund, normalizeContribution, normalizeContributions, contributionsTotal, normalizeEmergencyFund, NON_ESSENTIAL_CATEGORY_IDS, resolveTarget, monthsCovered, progressRatio, monthsToGoal;
var init_model$4 = __esmMin((() => {
	defaultEmergencyFund = () => ({
		balance: 0,
		targetMonths: 6,
		monthlyContribution: null,
		contributions: [],
		updatedAt: null
	});
	normalizeContribution = (raw) => {
		if (!raw || typeof raw !== "object") return null;
		const item = raw;
		const month = String(item.month || "");
		if (!/^\d{4}-\d{2}$/.test(month)) return null;
		const amount = Number(item.amount);
		if (!Number.isFinite(amount) || amount === 0) return null;
		return {
			id: typeof item.id === "string" && item.id ? item.id : `c_${month}_${amount}_${Math.random().toString(36).slice(2, 8)}`,
			month,
			amount,
			createdAt: typeof item.createdAt === "string" && item.createdAt ? item.createdAt : (/* @__PURE__ */ new Date()).toISOString()
		};
	};
	normalizeContributions = (raw) => {
		if (!Array.isArray(raw)) return [];
		const list = [];
		for (const item of raw) {
			const next = normalizeContribution(item);
			if (next) list.push(next);
		}
		return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	};
	/** Balance is always the sum of ledger entries. */
	contributionsTotal = (contributions) => contributions.reduce((sum, entry) => sum + entry.amount, 0);
	/** Normalize unknown JSON into a safe EmergencyFundState. */
	normalizeEmergencyFund = (raw) => {
		const base = defaultEmergencyFund();
		if (!raw || typeof raw !== "object") return base;
		const targetMonths = [
			3,
			6,
			12
		].includes(Number(raw.targetMonths)) ? Number(raw.targetMonths) : base.targetMonths;
		const contributions = normalizeContributions(raw.contributions);
		const storedBalance = typeof raw.balance === "number" && raw.balance >= 0 ? raw.balance : base.balance;
		return {
			balance: contributions.length > 0 ? contributionsTotal(contributions) : storedBalance,
			targetMonths,
			monthlyContribution: typeof raw.monthlyContribution === "number" && raw.monthlyContribution > 0 ? raw.monthlyContribution : null,
			contributions,
			updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null
		};
	};
	/**
	* Categories excluded from "essential" emergency-fund spend:
	* Entertainment (2), Gifts (4), Travel (11), Investment (13).
	*/
	NON_ESSENTIAL_CATEGORY_IDS = /* @__PURE__ */ new Set([
		"2",
		"4",
		"11",
		"13"
	]);
	resolveTarget = (fund, avgSpend) => {
		if (avgSpend > 0) return avgSpend * fund.targetMonths;
		return 0;
	};
	monthsCovered = (balance, avgSpend) => {
		if (avgSpend <= 0 || balance <= 0) return 0;
		return balance / avgSpend;
	};
	progressRatio = (balance, target) => {
		if (target <= 0) return 0;
		return Math.max(0, balance / target);
	};
	/** Months to reach target at the given contribution pace; null if unreachable. */
	monthsToGoal = (balance, target, contribution) => {
		if (target <= 0) return null;
		const remaining = target - balance;
		if (remaining <= 0) return 0;
		if (contribution == null || contribution <= 0) return null;
		return remaining / contribution;
	};
}));
// src/features/netWorth/model.ts
var roundWhole$1, newId, emptyNetWorthAssets, isValidAssetKind, sanitizeNetWorthAssets, buildNetWorth;
var init_model$3 = __esmMin((() => {
	/** Whole currency units only — no cents/bani. */
	roundWhole$1 = (value) => Math.round(value);
	newId = () => typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `asset_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
	emptyNetWorthAssets = () => ({
		v: 1,
		cash: 0,
		items: [],
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	isValidAssetKind = (value) => value === "cash" || value === "property" || value === "vehicle" || value === "other";
	sanitizeNetWorthAssets = (value) => {
		if (!value || typeof value !== "object") return emptyNetWorthAssets();
		const raw = value;
		const cashRaw = Number(raw.cash);
		const cash = Number.isFinite(cashRaw) ? roundWhole$1(cashRaw) : 0;
		const items = [];
		const seen = /* @__PURE__ */ new Set();
		if (Array.isArray(raw.items)) for (const row of raw.items) {
			if (!row || typeof row !== "object") continue;
			const item = row;
			const name = String(item.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
			const amount = Number(item.value);
			if (!name || !Number.isFinite(amount) || amount < 0) continue;
			const id = typeof item.id === "string" && item.id ? item.id : newId();
			if (seen.has(id)) continue;
			seen.add(id);
			items.push({
				id,
				name,
				value: roundWhole$1(amount),
				kind: isValidAssetKind(item.kind) ? item.kind : "other"
			});
		}
		return {
			v: 1,
			cash,
			items,
			updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
		};
	};
	buildNetWorth = (input) => {
		const includeFutureInterest = input.includeFutureInterest === true;
		const emergencyFund = roundWhole$1(Math.max(0, Number(input.emergencyFund) || 0));
		const cash = roundWhole$1(Number(input.cash) || 0);
		const customAssets = (input.customAssets || []).map((asset) => ({
			...asset,
			value: roundWhole$1(Math.max(0, Number(asset.value) || 0))
		})).filter((asset) => asset.name);
		const customAssetsTotal = roundWhole$1(customAssets.reduce((sum, asset) => sum + asset.value, 0));
		const loans = input.loans.map((loan) => {
			const principal = roundWhole$1(Math.max(0, Number(loan.principal) || 0));
			const interest = roundWhole$1(Math.max(0, Number(loan.interest) || 0));
			return {
				...loan,
				principal,
				interest,
				remaining: roundWhole$1(includeFutureInterest ? principal + interest : principal)
			};
		}).filter((loan) => loan.status !== "completed" || loan.remaining > 0);
		const liabilities = roundWhole$1(loans.reduce((sum, loan) => sum + loan.remaining, 0));
		const assets = roundWhole$1(emergencyFund + cash + customAssetsTotal);
		return {
			assets,
			emergencyFund,
			cash,
			customAssets,
			customAssetsTotal,
			liabilities,
			includeFutureInterest,
			loans,
			netWorth: roundWhole$1(assets - liabilities)
		};
	};
})), 
// src/features/location/geo.ts
rawBase, GEO_URL, displayNamesCache, getDisplayNames, countryName, once, download;
var init_geo = __esmMin((() => {
	rawBase = "/";
	GEO_URL = `${rawBase.endsWith("/") ? rawBase : `${rawBase}/`}geo/`;
	"AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" ");
	displayNamesCache = /* @__PURE__ */ new Map();
	getDisplayNames = (lang = "en") => {
		if (typeof Intl.DisplayNames !== "function") return null;
		if (!displayNamesCache.has(lang)) try {
			displayNamesCache.set(lang, new Intl.DisplayNames([lang], { type: "region" }));
		} catch {
			displayNamesCache.set(lang, null);
		}
		return displayNamesCache.get(lang) ?? null;
	};
	countryName = (cc, lang = "en") => {
		if (!cc) return "";
		return getDisplayNames(lang)?.of(cc) ?? cc;
	};
	/** Downloads once and shares the result. A failed download is tried again next time. */
	once = (load) => {
		let pending = null;
		return () => {
			pending ??= load().catch((error) => {
				pending = null;
				throw error;
			});
			return pending;
		};
	};
	download = async (file) => {
		const response = await fetch(GEO_URL + file);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return response;
	};
	once(async () => {
		const file = await (await download("countries-v1.json")).json();
		const { scale, translate } = file.transform;
		const arcs = file.arcs.map((arc) => {
			let x = 0;
			let y = 0;
			return arc.map(([dx, dy]) => {
				x += dx;
				y += dy;
				return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
			});
		});
		const toRing = (indexes) => indexes.flatMap((index) => index >= 0 ? arcs[index] : [...arcs[~index]].reverse());
		return Object.entries(file.countries).flatMap(([cc, polygons]) => polygons.map((polygon) => {
			const rings = polygon.map(toRing);
			const box = [
				1e400,
				1e400,
				-1e400,
				-1e400
			];
			for (const [lng, lat] of rings[0]) {
				box[0] = Math.min(box[0], lng);
				box[1] = Math.min(box[1], lat);
				box[2] = Math.max(box[2], lng);
				box[3] = Math.max(box[3], lat);
			}
			return {
				cc,
				box,
				rings
			};
		}));
	});
	once(async () => (await download("cities-v1.txt")).text());
}));
// src/shared/utils/loanSort.ts
var processLoans;
var init_loanSort = __esmMin((() => {
	processLoans = (loans) => {
		return loans.map((loan) => {
			if (!loan.cr && loan.sdt) loan.cr = new Date(loan.sdt).getTime();
			return loan;
		}).sort((a, b) => {
			const crA = a.cr || (a.sdt ? new Date(a.sdt).getTime() : 0);
			return (b.cr || (b.sdt ? new Date(b.sdt).getTime() : 0)) - crA;
		});
	};
}));
// src/tags/catalog.ts
var INCOME_TAG_KEY, NO_TAGS, tagGroups, defaultTagsFor, activeTags, sanitizeMap;
var init_catalog = __esmMin((() => {
	init_constants();
	INCOME_TAG_KEY = "income";
	NO_TAGS = [];
	tagGroups = () => [...categories.filter((category) => category.value).map((category) => ({
		key: category.value,
		label: category.label
	})), {
		key: INCOME_TAG_KEY,
		label: "Income"
	}];
	/** Built-in list for one category id, or income. Same array every call. */
	defaultTagsFor = (key) => {
		if (key === "income") return incomeSuggestions;
		return getSuggestions()[key] ?? NO_TAGS;
	};
	/** The list forms, filters, and the assistant should use right now. */
	activeTags = (catalog, key) => {
		if (catalog.mode !== "custom") return defaultTagsFor(key);
		return catalog.custom[key] ?? NO_TAGS;
	};
	sanitizeMap = (value) => {
		if (!value || typeof value !== "object") return {};
		const map = {};
		for (const [key, tags] of Object.entries(value)) {
			if (!Array.isArray(tags)) continue;
			const clean = tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim()).filter(Boolean);
			if (clean.length) map[key] = clean;
		}
		return map;
	};
}));
// src/features/trips/model.ts
var DAY_MS$4, localToday$1, parseTrips, visibleTrips, daysBetween$2, tripDays;
var init_model$2 = __esmMin((() => {
	DAY_MS$4 = 864e5;
	localToday$1 = () => {
		const now = /* @__PURE__ */ new Date();
		return (/* @__PURE__ */ new Date(now.getTime() - now.getTimezoneOffset() * 6e4)).toISOString().slice(0, 10);
	};
	/** Throws on text that isn't a trip list, so it is never mistaken for "no trips" and overwritten. */
	parseTrips = (text) => {
		if (!text) return [];
		const parsed = JSON.parse(text);
		if (parsed?.v !== 1 || !Array.isArray(parsed.trips)) throw new Error("Unknown trips format");
		return parsed.trips;
	};
	visibleTrips = (trips) => trips.filter((trip) => !trip.deleted).sort((a, b) => b.start.localeCompare(a.start));
	daysBetween$2 = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS$4);
	tripDays = (trip, today = localToday$1()) => {
		const until = trip.end || (trip.start <= today ? today : trip.start);
		return Math.max(1, daysBetween$2(trip.start, until) + 1);
	};
}));
// src/features/location/model.ts
var parseLocation;
var init_model$1 = __esmMin((() => {
	/** Reads the JSON stored in DB, or an already parsed location. Anything else is "no location". */
	parseLocation = (value) => {
		let parsed = value;
		if (typeof value === "string") {
			const trimmed = value.trim();
			if (!trimmed) return void 0;
			try {
				parsed = JSON.parse(trimmed);
			} catch {
				return;
			}
		}
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
		return parsed.v === 1 ? parsed : void 0;
	};
})), 
// src/shared/utils/utils.ts
transformToNumber, transformDateFormat, getLoanStatus, extractHashtags;
var init_utils = __esmMin((() => {
	init_constants();
	init_loanSort();
	categories.reduce((acc, item) => {
		acc[item.value] = item.label;
		return acc;
	}, {});
	transformToNumber = (value) => {
		if (typeof value === "number") return value;
		return value?.includes(".") ? parseFloat(value) : parseInt(value, 10);
	};
	transformDateFormat = (dateString) => {
		const [year, month, day] = dateString.split("-");
		return `${day}.${month}.${year}`;
	};
	getLoanStatus = (status) => {
		if (status === "completed") return "completed";
		if (status === "in_progress") return "active";
		return "pending";
	};
	/**
	* Extract hashtags from a text string
	* @param text - Text to extract hashtags from
	* @returns Array of hashtags (without #)
	*/
	extractHashtags = (text) => {
		if (!text) return [];
		const matches = text.match(/#([\w-]+)/g);
		if (!matches) return [];
		return matches.map((match) => match.substring(1));
	};
}));
// src/integrations/server/tagStore.ts
var getTagCatalog;
var init_tagStore = __esmMin((() => {
	init_requestScope();
	getTagCatalog = () => currentScope().tagCatalog;
}));
// src/ai/data.ts
var categoryLabel, normalizeText, cache$1, getAiItems, visibleDescription, round, localToday, sumAmounts;
var init_data = __esmMin((() => {
	init_constants();
	init_utils();
	categoryLabel = (id) => categories.find((c) => c.value === id)?.label || "";
	normalizeText = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
	cache$1 = /* @__PURE__ */ new WeakMap();
	/** Normalized, newest-first items. Memoized per `raw` array (it is replaced on every sync). */
	getAiItems = (raw) => {
		const cached = cache$1.get(raw);
		if (cached) return cached;
		const items = raw.filter((item) => item.type === "transaction" || item.type === "incomes").map((item) => {
			const date = (item.dt || "").slice(0, 10);
			const desc = (item.dsc || "").trim();
			return {
				date,
				month: date.slice(0, 7),
				amount: parseFloat(item.sum) || 0,
				kind: item.type === "incomes" ? "income" : "expense",
				cat: item.type === "incomes" ? "" : item.cat || "",
				desc,
				search: normalizeText(desc),
				id: item.id,
				createdAt: Number(item.cr) || void 0,
				...item.loc?.cc ? { country: item.loc.cc } : {},
				...item.loc?.city ? { city: item.loc.city } : {},
				...item.loc?.trip ? { tripId: item.loc.trip } : {}
			};
		}).filter((item) => item.date.length === 10).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
		cache$1.set(raw, items);
		return items;
	};
	/** Description as shown to the model: full text, or only hashtags when sharing is off. */
	visibleDescription = (desc, shareDescriptions) => shareDescriptions ? desc.replace(/\|/g, "/").replace(/\s+/g, " ") : extractHashtags(desc).map((tag) => `#${tag}`).join(" ");
	round = (value, decimals = 2) => {
		const factor = 10 ** decimals;
		return Math.round(value * factor) / factor;
	};
	localToday = () => {
		const now = /* @__PURE__ */ new Date();
		const offset = now.getTimezoneOffset() * 6e4;
		return new Date(now.getTime() - offset).toISOString().slice(0, 10);
	};
	sumAmounts = (items) => round(items.reduce((sum, i) => sum + i.amount, 0));
}));
// src/features/expenses/budgets/model.ts
var monthKeyLabel, monthPaceForView, budgetStatus, budgetChoices, labelFor$1, expenseMonthsBefore, countCompleteExpenseMonths, buildBudgetBaseline, buildBudgets, summarizeBudgets;
var init_model = __esmMin((() => {
	init_data();
	init_constants();
	monthKeyLabel = (key) => {
		const [year, month] = key.split("-").map(Number);
		if (!year || !month || month < 1 || month > 12) return key;
		return `${monthNames[month - 1]} ${year}`;
	};
	/** Share of a month that has elapsed for the viewed month. */
	monthPaceForView = (viewedKey, today) => {
		const current = today.slice(0, 7);
		if (viewedKey < current) return 1;
		if (viewedKey > current) return 0;
		const [year, month, day] = today.split("-").map(Number);
		return Math.min(1, day / new Date(year, month, 0).getDate());
	};
	budgetStatus = (ratio, pace) => {
		if (ratio > 1.001) return "over";
		if (ratio > pace + .15) return "ahead";
		return "ok";
	};
	budgetChoices = (completeMonths) => {
		if (completeMonths <= 0) return {
			options: [],
			defaultWindow: 1
		};
		const options = [];
		if (completeMonths >= 3) options.push(3);
		if (completeMonths >= 6) options.push(6);
		if (completeMonths >= 12) options.push(12);
		if (completeMonths >= 1 && completeMonths < 3) options.push(1);
		options.push("all");
		return {
			options,
			defaultWindow: completeMonths >= 12 ? 12 : completeMonths >= 6 ? 6 : completeMonths >= 3 ? 3 : completeMonths >= 1 ? 1 : "all"
		};
	};
	labelFor$1 = (id) => id === "0" || id === "" ? "Uncategorized" : categoryLabel(id) || "Category";
	/** Completed months that contain expenses, oldest first. The viewed month is excluded. */
	expenseMonthsBefore = (items, viewedKey) => [...new Set(items.filter((item) => item.kind === "expense" && item.month < viewedKey).map((item) => item.month))].sort();
	countCompleteExpenseMonths = (items, viewedKey) => expenseMonthsBefore(items, viewedKey).length;
	buildBudgetBaseline = (items, viewedKey, windowSize) => {
		const before = expenseMonthsBefore(items, viewedKey);
		const months = windowSize === "all" ? before : before.slice(-windowSize);
		if (!months.length) return null;
		const monthSet = new Set(months);
		const totals = /* @__PURE__ */ new Map();
		const spentByCategory = {};
		for (const item of items) {
			if (item.kind !== "expense") continue;
			const id = item.cat || "0";
			if (item.month === viewedKey) spentByCategory[id] = (spentByCategory[id] || 0) + item.amount;
			if (monthSet.has(item.month)) totals.set(id, (totals.get(id) || 0) + item.amount);
		}
		const categories = [...totals.entries()].map(([id, total]) => ({
			id,
			label: labelFor$1(id),
			average: round(total / months.length)
		})).filter((category) => category.average > 1).sort((a, b) => b.average - a.average || a.label.localeCompare(b.label));
		if (!categories.length) return null;
		const budgeted = new Set(categories.map((category) => category.id));
		const unbudgeted = Object.entries(spentByCategory).filter(([id, spent]) => !budgeted.has(id) && spent > 0).map(([id, spent]) => ({
			id,
			label: labelFor$1(id),
			spent: round(spent)
		})).sort((a, b) => b.spent - a.spent);
		return {
			months,
			categories,
			spentByCategory: Object.fromEntries(Object.entries(spentByCategory).map(([id, value]) => [id, round(value)])),
			unbudgeted
		};
	};
	buildBudgets = (baseline) => baseline.categories.map((category) => {
		const spent = baseline.spentByCategory[category.id] || 0;
		return {
			id: category.id,
			label: category.label,
			spent,
			budget: category.average,
			ratio: spent / category.average,
			left: round(category.average - spent)
		};
	}).sort((a, b) => b.ratio - a.ratio || b.spent - a.spent);
	summarizeBudgets = (rings) => {
		const spent = round(rings.reduce((sum, ring) => sum + ring.spent, 0));
		const budget = round(rings.reduce((sum, ring) => sum + ring.budget, 0));
		return {
			spent,
			budget,
			ratio: budget > 0 ? spent / budget : 0,
			over: rings.filter((ring) => ring.ratio > 1.001).length
		};
	};
}));
// src/features/expenses/components/Charts/familyTotals.ts
var sharedTotalsFromItems;
var init_familyTotals = __esmMin((() => {
	/** Own expenses in shared categories (works offline / with encryption). */
	sharedTotalsFromItems = (items, shared) => {
		const map = /* @__PURE__ */ new Map();
		for (const item of items) {
			const cat = item.cat != null ? String(item.cat) : "";
			if (item.kind !== "expense" || !cat || !shared.has(cat)) continue;
			if (item.month.length !== 7) continue;
			const key = `${item.month}\0${cat}`;
			map.set(key, (map.get(key) || 0) + item.amount);
		}
		return [...map.entries()].map(([key, amount]) => {
			const [month, cat] = key.split("\0");
			return {
				date: `${month}-01`,
				month,
				amount,
				kind: "expense",
				cat,
				desc: "",
				search: ""
			};
		}).filter((row) => row.amount > 0).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
	};
}));
// src/shared/hooks/useTags.ts
var normalizeTag;
var init_useTags = __esmMin((() => {
	/**
	* Normalize tag name (convert to lowercase, replace spaces/special chars with hyphens)
	*/
	normalizeTag = (suggestion) => {
		return suggestion.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
	};
}));
// src/ai/tools/expenseTools.ts
var CATEGORY_IDS, CATEGORY_KEYWORDS, clampLimit$4, tokens, bareDescription, textSimilarity, keywordVotes, tagsForCategory, pickTagsForQuery, confidenceOf, suggestCategory, resolveCategoryArg, prepareTransaction, listCategoryTags, findSimilarExpenses, monthGap, recurringBuckets, detectRecurring, DATE_ONLY$1, MONTH_ONLY, DAY_MS$3, dayNumber$1, dateOfDayNumber$1, boundOf, findSpendingGaps, daysInMonthUtc, shiftMonthYm, rankEmptyDaysByMonth, rangeOf, recordedAt, MAX_CANDIDATES, getTransactionDetails, getDailySummary, expenseToolDeclarations, expenseToolExecutors, EXPENSE_TOOL_LABELS;
var init_expenseTools = __esmMin((() => {
	init_constants();
	init_utils();
	init_useTags();
	init_catalog();
	init_tagStore();
	init_config();
	init_data();
	CATEGORY_IDS = categories.map((c) => c.value).filter(Boolean);
	/** Lightweight keyword hints when history has no strong match. */
	CATEGORY_KEYWORDS = {
		"1": [
			"haine",
			"pantaloni",
			"tricou",
			"incaltaminte",
			"pantofi",
			"rochie",
			"geaca",
			"clothing",
			"shoes"
		],
		"2": [
			"restaurant",
			"cafea",
			"cinema",
			"concert",
			"alcool",
			"bere",
			"vin",
			"entertainment",
			"happy hour"
		],
		"3": [
			"paine",
			"lapte",
			"market",
			"mancare",
			"alimente",
			"glovo",
			"lunch",
			"apa",
			"food",
			"grocery"
		],
		"4": [
			"cadou",
			"flori",
			"gift",
			"birthday",
			"zi de nastere"
		],
		"5": [
			"covor",
			"carpet",
			"detergent",
			"curatenie",
			"lampa",
			"lamp",
			"mobilier",
			"perdele",
			"lenjerie",
			"farfurii",
			"household",
			"scutece"
		],
		"6": [
			"chirie",
			"rent",
			"ipoteca",
			"mortgage",
			"rata",
			"housing",
			"apartament"
		],
		"7": [
			"farmacie",
			"doctor",
			"stomatolog",
			"medic",
			"asigurare",
			"sport",
			"pharmacy",
			"dental"
		],
		"8": [
			"tunsoare",
			"haircut",
			"unghii",
			"nails",
			"abonament",
			"netflix",
			"spotify",
			"beauty",
			"subscription"
		],
		"9": [
			"benzina",
			"motorina",
			"taxi",
			"parcare",
			"troleibus",
			"autobuz",
			"fuel",
			"car wash",
			"service auto"
		],
		"10": [
			"gaz",
			"lumina",
			"curent",
			"apa",
			"orange",
			"moldcell",
			"internet",
			"utilities",
			"bloc"
		],
		"11": [
			"vacanta",
			"concediu",
			"travel",
			"avion",
			"hotel",
			"romania"
		],
		"12": [
			"gradinita",
			"jucarii",
			"scoala",
			"family",
			"leo",
			"copil"
		],
		"13": [
			"investitie",
			"actiuni",
			"fond",
			"investment",
			"broker"
		]
	};
	clampLimit$4 = (value, fallback, max) => {
		const n = Math.floor(Number(value));
		return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
	};
	tokens = (text) => text.split(/[^a-z0-9]+/).map((t) => t.trim()).filter((t) => t.length >= 2);
	bareDescription = (search) => search.replace(/\s*#\S+/g, "").trim() || search;
	/** 0–1 similarity: substring and token overlap. */
	textSimilarity = (query, haystack) => {
		const q = normalizeText(query);
		const h = normalizeText(haystack);
		if (!q || !h) return 0;
		if (q === h) return 1;
		if (h.includes(q) || q.includes(h)) return .92;
		const qt = tokens(q);
		const ht = tokens(h);
		if (!qt.length || !ht.length) return 0;
		const hSet = new Set(ht);
		let hit = 0;
		for (const t of qt) {
			if (hSet.has(t)) {
				hit += 1;
				continue;
			}
			if ([...hSet].some((x) => x.includes(t) || t.includes(x))) hit += .7;
		}
		return Math.min(1, hit / qt.length);
	};
	keywordVotes = (query) => {
		const q = normalizeText(query);
		const votes = /* @__PURE__ */ new Map();
		for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
			let score = 0;
			for (const word of words) {
				const w = normalizeText(word);
				if (q.includes(w) || tokens(q).some((t) => t === w || t.includes(w) || w.includes(t))) score += w.length >= 5 ? 1.2 : 1;
			}
			if (score) votes.set(cat, score);
		}
		return votes;
	};
	tagsForCategory = (categoryId) => {
		const catalog = getTagCatalog();
		return activeTags(catalog, categoryId).map((tag) => normalizeTag(tag));
	};
	pickTagsForQuery = (query, categoryId, limit = 2) => {
		const q = normalizeText(query);
		return tagsForCategory(categoryId).map((tag) => ({
			tag,
			score: textSimilarity(q, tag)
		})).filter((row) => row.score >= .5).sort((a, b) => b.score - a.score).slice(0, limit).map((row) => row.tag);
	};
	confidenceOf = (score) => {
		if (score >= 3) return "high";
		if (score >= 1.2) return "medium";
		return "low";
	};
	suggestCategory = (ctx, args) => {
		const query = String(args.query || args.description || args.item || "").trim();
		if (query.length < 2) return { error: "query must be at least 2 characters" };
		const q = normalizeText(query);
		const expenses = ctx.items.filter((i) => i.kind === "expense");
		const historyVotes = /* @__PURE__ */ new Map();
		const similar = [];
		for (const item of expenses) {
			const score = textSimilarity(q, bareDescription(item.search));
			if (score < .35) continue;
			const weight = score * (1 + Math.min(2, Math.abs(item.amount) / 1e3));
			historyVotes.set(item.cat, (historyVotes.get(item.cat) || 0) + weight);
			similar.push({
				date: item.date,
				amount: round(item.amount),
				categoryId: item.cat,
				category: categoryLabel(item.cat) || item.cat,
				description: visibleDescription(item.desc, ctx.shareDescriptions),
				score: round(score, 2)
			});
		}
		similar.sort((a, b) => b.score - a.score || (a.date < b.date ? 1 : -1));
		const topSimilar = similar.slice(0, clampLimit$4(args.limit, 5, 15));
		const keyword = keywordVotes(query);
		const combined = /* @__PURE__ */ new Map();
		for (const id of CATEGORY_IDS) {
			const h = historyVotes.get(id) || 0;
			const k = keyword.get(id) || 0;
			const total = h * 1.6 + k;
			if (total > 0) combined.set(id, total);
		}
		const ranked = [...combined.entries()].sort((a, b) => b[1] - a[1]);
		if (!ranked.length) return {
			query,
			categoryId: "8",
			category: categoryLabel("8") || "Personal",
			confidence: "low",
			reason: "No strong history or keyword match; Personal is the fallback category.",
			suggestedTags: [],
			similar: topSimilar,
			prefill: {
				categoryId: "8",
				description: query,
				tags: []
			}
		};
		const [bestId, bestScore] = ranked[0];
		const alt = ranked[1];
		const fromHistory = (historyVotes.get(bestId) || 0) >= (keyword.get(bestId) || 0);
		const suggestedTags = pickTagsForQuery(query, bestId);
		const description = topSimilar[0] && topSimilar[0].score >= .85 && ctx.shareDescriptions ? topSimilar[0].description.replace(/\s*#\S+/g, "").trim() || query : query;
		return {
			query,
			categoryId: bestId,
			category: categoryLabel(bestId) || bestId,
			confidence: confidenceOf(bestScore),
			reason: fromHistory ? `Based on similar past expenses (${topSimilar.length} match${topSimilar.length === 1 ? "" : "es"}).` : "Based on product keywords; little matching history found.",
			...alt ? { alternative: {
				categoryId: alt[0],
				category: categoryLabel(alt[0]) || alt[0],
				reason: "Next-closest match"
			} } : {},
			suggestedTags,
			similar: topSimilar,
			prefill: {
				categoryId: bestId,
				description,
				tags: suggestedTags
			}
		};
	};
	resolveCategoryArg = (raw) => {
		const needle = String(raw ?? "").trim();
		if (!needle) return "";
		if (CATEGORY_IDS.includes(needle)) return needle;
		const norm = normalizeText(needle);
		return categories.find((c) => c.value && normalizeText(c.label) === norm)?.value || "";
	};
	/**
	* Builds a prefill for the Add Transaction or Add Income form. Nothing is saved:
	* the user taps the add button and confirms the form.
	*/
	prepareTransaction = (ctx, args) => {
		const kind = args.kind === "income" ? "income" : "expense";
		const description = String(args.description || "").trim().slice(0, 120);
		const amountRaw = Number(args.amount);
		const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? round(amountRaw) : null;
		const dateRaw = String(args.date || "").trim();
		const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) && !Number.isNaN(Date.parse(dateRaw)) ? dateRaw : null;
		if (!description && amount == null) return { error: "Give at least a description or an amount." };
		const explicitTags = Array.isArray(args.tags) ? args.tags.map((t) => normalizeTag(String(t ?? "").replace(/^#+/, ""))).filter(Boolean) : [];
		let categoryId = kind === "income" ? "" : resolveCategoryArg(args.category);
		let tags = [...explicitTags];
		let finalDescription = description;
		let confidence = kind === "income" ? null : categoryId ? "given" : null;
		if (kind === "expense") {
			if (!categoryId && description.length >= 2) {
				const suggestion = suggestCategory(ctx, { query: description });
				categoryId = String(suggestion.categoryId || "");
				confidence = suggestion.confidence;
				const prefill = suggestion.prefill;
				if (!tags.length) tags = prefill?.tags ?? [];
				finalDescription = prefill?.description || description;
			} else if (categoryId && !tags.length && description.length >= 2) tags = pickTagsForQuery(description, categoryId);
		} else if (!tags.length && description.length >= 2) tags = pickTagsForQuery(description, INCOME_TAG_KEY);
		return {
			kind,
			categoryId: categoryId || null,
			category: categoryId ? categoryLabel(categoryId) || categoryId : null,
			categoryConfidence: confidence,
			description: finalDescription,
			tags,
			amount,
			date,
			missing: [...amount == null ? ["amount"] : [], ...date ? [] : ["date (the form defaults to today)"]],
			prefill: {
				kind,
				categoryId,
				description: finalDescription,
				tags,
				amount,
				date
			},
			note: "Nothing was saved. The user must tap the add button under your answer and confirm the form."
		};
	};
	listCategoryTags = (_ctx, args) => {
		const catalog = getTagCatalog();
		const rawCategory = args.category ? String(args.category).trim() : "";
		const wantIncomeOnly = rawCategory && (normalizeText(rawCategory) === "income" || rawCategory === "income");
		const only = wantIncomeOnly ? INCOME_TAG_KEY : rawCategory ? resolveCategoryArg(rawCategory) || rawCategory : "";
		const includeIncome = args.includeIncome === true || wantIncomeOnly;
		const groups = tagGroups().filter((group) => includeIncome || group.key !== "income").filter((group) => !only || group.key === only).map((group) => {
			const tags = activeTags(catalog, group.key).map((tag) => normalizeTag(tag));
			return {
				categoryId: group.key,
				category: group.key === "income" ? "Income" : categoryLabel(group.key) || group.label,
				tags
			};
		}).filter((group) => group.tags.length > 0);
		if (only && !groups.length) return {
			categoryId: only,
			category: only === "income" ? "Income" : categoryLabel(only) || only,
			tags: [],
			note: "No tags configured for this category."
		};
		return {
			mode: catalog.mode,
			groupCount: groups.length,
			groups
		};
	};
	findSimilarExpenses = (ctx, args) => {
		const query = String(args.query || args.description || "").trim();
		if (query.length < 2) return { error: "query must be at least 2 characters" };
		if (!ctx.shareDescriptions) return { error: "The user disabled sharing descriptions. Use hashtag filters via aggregate instead." };
		const minScore = typeof args.minScore === "number" ? args.minScore : .35;
		const limit = clampLimit$4(args.limit, 10, AI_LIMITS.toolRowsMax);
		const cats = Array.isArray(args.categories) ? new Set(args.categories.map(String)) : null;
		const rows = ctx.items.filter((i) => i.kind === "expense").filter((i) => !cats || cats.has(i.cat)).map((item) => ({
			item,
			score: textSimilarity(query, bareDescription(item.search))
		})).filter((row) => row.score >= minScore).sort((a, b) => b.score - a.score || (a.item.date < b.item.date ? 1 : -1)).slice(0, limit);
		return {
			query,
			matched: rows.length,
			columns: "date|amount|category|description|score",
			rows: rows.map(({ item, score }) => `${item.date}|${round(item.amount)}|${categoryLabel(item.cat) || item.cat}|${visibleDescription(item.desc, true)}|${round(score, 2)}`).join("\n")
		};
	};
	monthGap = (a, b) => {
		const [ay, am] = a.split("-").map(Number);
		const [by, bm] = b.split("-").map(Number);
		return Math.abs(ay * 12 + am - (by * 12 + bm));
	};
	/** Expenses of the last `lookback` months grouped by description, or by tags. */
	recurringBuckets = (ctx, lookback) => {
		const [ty, tm] = localToday().slice(0, 7).split("-").map(Number);
		const earliestDate = new Date(ty, tm - 1 - lookback, 1);
		const earliest = `${earliestDate.getFullYear()}-${String(earliestDate.getMonth() + 1).padStart(2, "0")}`;
		const buckets = /* @__PURE__ */ new Map();
		for (const item of ctx.items) {
			if (item.kind !== "expense" || item.month < earliest) continue;
			if (!ctx.shareDescriptions && !extractHashtags(item.desc).length) continue;
			const bare = bareDescription(item.search);
			const tags = extractHashtags(item.desc).map((t) => normalizeText(t)).sort();
			const key = bare.length >= 3 ? `d:${bare}` : tags.length ? `t:${item.cat}:${tags.join(",")}` : "";
			if (!key) continue;
			const bucket = buckets.get(key) || {
				key,
				label: ctx.shareDescriptions ? item.desc.replace(/\s*#\S+/g, "").trim() || bare : tags.map((t) => `#${t}`).join(" ") || bare,
				cat: item.cat,
				amounts: [],
				months: /* @__PURE__ */ new Set(),
				lastDate: item.date,
				items: []
			};
			bucket.items.push(item);
			bucket.amounts.push(item.amount);
			bucket.months.add(item.month);
			if (item.date > bucket.lastDate) bucket.lastDate = item.date;
			if (!bucket.cat && item.cat) bucket.cat = item.cat;
			buckets.set(key, bucket);
		}
		return [...buckets.values()];
	};
	detectRecurring = (ctx, args) => {
		const explicitMin = args.minMonths != null;
		const minMonths = clampLimit$4(args.minMonths, 3, 12);
		const lookback = clampLimit$4(args.months, 24, 60);
		const limit = clampLimit$4(args.limit, 15, 40);
		const candidates = recurringBuckets(ctx, lookback).filter((b) => b.months.size >= (explicitMin ? minMonths : 2)).map((b) => {
			const amounts = [...b.amounts].sort((a, c) => a - c);
			const median = amounts[Math.floor(amounts.length / 2)] || 0;
			const stableAmount = amounts.filter((a) => median === 0 || Math.abs(a - median) / Math.max(Math.abs(median), 1) <= .2).length / amounts.length >= .7;
			const months = [...b.months].sort();
			const gaps = [];
			for (let i = 1; i < months.length; i++) gaps.push(monthGap(months[i - 1], months[i]));
			const avgGap = gaps.length ? gaps.reduce((s, g) => s + g, 0) / gaps.length : 0;
			const cadence = avgGap > 0 && avgGap <= 1.4 ? "monthly" : avgGap <= 3.5 ? "quarterly" : avgGap >= 5 && avgGap <= 7 ? "half-yearly" : avgGap >= 10.5 && avgGap <= 13.5 ? "yearly" : "irregular";
			return {
				description: b.label.replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 80),
				categoryId: b.cat,
				category: categoryLabel(b.cat) || b.cat,
				count: b.amounts.length,
				months: b.months.size,
				avgAmount: round(b.amounts.reduce((s, a) => s + a, 0) / b.amounts.length),
				medianAmount: round(median),
				stableAmount,
				cadence,
				lastDate: b.lastDate,
				score: b.months.size * (stableAmount ? 1.4 : 1) * (cadence === "monthly" ? 1.3 : cadence === "yearly" || cadence === "half-yearly" ? 1.2 : 1)
			};
		}).filter((c) => {
			const longCadence = c.cadence === "half-yearly" || c.cadence === "yearly";
			if (c.months < minMonths && !(longCadence && !explicitMin && c.stableAmount)) return false;
			return c.stableAmount || c.cadence === "monthly";
		}).sort((a, b) => b.score - a.score || b.avgAmount - a.avgAmount).slice(0, limit).map(({ score: _score, ...rest }) => rest);
		return {
			lookbackMonths: lookback,
			minMonths,
			matched: candidates.length,
			columns: "description|category|count|months|avgAmount|medianAmount|stableAmount|cadence|lastDate",
			rows: candidates.map((c) => `${c.description}|${c.category}|${c.count}|${c.months}|${c.avgAmount}|${c.medianAmount}|${c.stableAmount}|${c.cadence}|${c.lastDate}`).join("\n"),
			note: "Candidates with similar amounts across multiple months — likely subscriptions or repeating bills (monthly, quarterly, half-yearly or yearly)."
		};
	};
	DATE_ONLY$1 = /^\d{4}-\d{2}-\d{2}$/;
	MONTH_ONLY = /^\d{4}-\d{2}$/;
	DAY_MS$3 = 864e5;
	/** Whole days since 1970-01-01 for a YYYY-MM-DD string (UTC, so no timezone drift). */
	dayNumber$1 = (date) => {
		const [y, m, d] = date.split("-").map(Number);
		return Math.round(Date.UTC(y, m - 1, d) / DAY_MS$3);
	};
	dateOfDayNumber$1 = (n) => (/* @__PURE__ */ new Date(n * DAY_MS$3)).toISOString().slice(0, 10);
	/** `YYYY-MM` becomes the first or last day of that month; `YYYY-MM-DD` is kept. */
	boundOf = (value, end) => {
		if (typeof value !== "string") return null;
		const v = value.trim();
		if (DATE_ONLY$1.test(v)) return v;
		if (MONTH_ONLY.test(v)) {
			if (!end) return `${v}-01`;
			const [y, m] = v.split("-").map(Number);
			return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
		}
		return null;
	};
	/**
	* Longest stretches with no transaction. Runs on every item (full history by
	* default), so the answer is exact rather than estimated from monthly totals.
	*/
	findSpendingGaps = (ctx, args) => {
		const kind = args.kind === "expense" || args.kind === "income" ? args.kind : "any";
		const fromBound = boundOf(args.from, false);
		const toBound = boundOf(args.to, true);
		const today = localToday();
		const endDate = !toBound || toBound > today ? today : toBound;
		const n = Math.floor(Number(args.limit));
		const limit = Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 5;
		const cats = Array.isArray(args.categories) && args.categories.length ? new Set(args.categories.map(String)) : null;
		const days = /* @__PURE__ */ new Set();
		for (const item of ctx.items) {
			if (!DATE_ONLY$1.test(item.date)) continue;
			if (kind !== "any" && item.kind !== kind) continue;
			if (cats && !cats.has(item.cat)) continue;
			if (fromBound && item.date < fromBound) continue;
			if (toBound && item.date > toBound) continue;
			days.add(dayNumber$1(item.date));
		}
		const sorted = [...days].sort((a, b) => a - b);
		if (!sorted.length) return {
			transactionDays: 0,
			note: "No transactions in this period."
		};
		const gaps = [];
		for (let i = 1; i < sorted.length; i++) {
			const empty = sorted[i] - sorted[i - 1] - 1;
			if (empty > 0) gaps.push({
				start: dateOfDayNumber$1(sorted[i - 1]),
				end: dateOfDayNumber$1(sorted[i]),
				days: empty,
				ongoing: false
			});
		}
		const last = sorted[sorted.length - 1];
		const currentEmptyDays = Math.max(0, dayNumber$1(endDate) - last - 1);
		if (currentEmptyDays > 0) gaps.push({
			start: dateOfDayNumber$1(last),
			end: null,
			days: currentEmptyDays,
			ongoing: true
		});
		const ranked = gaps.sort((a, b) => b.days - a.days).slice(0, limit);
		const longest = ranked[0];
		return {
			kind,
			categories: cats ? [...cats] : null,
			windowStart: dateOfDayNumber$1(sorted[0]),
			windowEnd: endDate,
			transactionDays: sorted.length,
			longestEmptyDays: longest?.days ?? 0,
			longestFrom: longest?.start ?? null,
			longestTo: longest?.end ?? null,
			currentEmptyDays,
			lastTransactionDate: dateOfDayNumber$1(last),
			columns: "lastTransactionBefore|firstTransactionAfter|emptyDays|ongoing",
			rows: ranked.map((g) => `${g.start}|${g.end ?? ""}|${g.days}|${g.ongoing ? "yes" : "no"}`).join("\n"),
			note: "emptyDays counts the full days with no matching transaction between two transaction days. Days before the first transaction in the window are not counted. With categories set, only the user's own rows in those categories count (for household shared gaps use find_family_spending_gaps)."
		};
	};
	daysInMonthUtc = (yearMonth) => {
		const [y, m] = yearMonth.split("-").map(Number);
		return new Date(Date.UTC(y, m, 0)).getUTCDate();
	};
	shiftMonthYm = (month, delta) => {
		const [y, m] = month.split("-").map(Number);
		const d = new Date(Date.UTC(y, m - 1 + delta, 1));
		return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
	};
	/**
	* Rank calendar months by how many days had no matching transaction.
	* Window starts at the first month with data (or `from`), so empty history
	* before the first transaction does not inflate early months.
	*/
	rankEmptyDaysByMonth = (ctx, args) => {
		const kind = args.kind === "income" || args.kind === "any" ? args.kind : "expense";
		const fromBound = boundOf(args.from, false);
		const toBound = boundOf(args.to, true);
		const today = localToday();
		const endDate = !toBound || toBound > today ? today : toBound;
		const cats = Array.isArray(args.categories) && args.categories.length ? new Set(args.categories.map(String)) : null;
		const n = Math.floor(Number(args.limit));
		const limit = Number.isFinite(n) && n > 0 ? Math.min(n, 36) : 12;
		const daysByMonth = /* @__PURE__ */ new Map();
		let firstDate = "";
		for (const item of ctx.items) {
			if (!DATE_ONLY$1.test(item.date)) continue;
			if (kind !== "any" && item.kind !== kind) continue;
			if (cats && !cats.has(item.cat)) continue;
			if (fromBound && item.date < fromBound) continue;
			if (item.date > endDate) continue;
			const month = item.date.slice(0, 7);
			let set = daysByMonth.get(month);
			if (!set) {
				set = /* @__PURE__ */ new Set();
				daysByMonth.set(month, set);
			}
			set.add(item.date);
			if (!firstDate || item.date < firstDate) firstDate = item.date;
		}
		if (!firstDate) return {
			kind,
			categories: cats ? [...cats] : null,
			monthCount: 0,
			note: "No matching transactions in this period."
		};
		const startMonth = fromBound ? fromBound.slice(0, 7) : firstDate.slice(0, 7);
		const endMonth = endDate.slice(0, 7);
		const todayDay = Number(today.slice(8, 10));
		const rows = [];
		for (let month = startMonth; month <= endMonth && rows.length < 120; month = shiftMonthYm(month, 1)) {
			const dim = daysInMonthUtc(month);
			const daysCounted = month === today.slice(0, 7) ? Math.min(dim, todayDay) : dim;
			const daysWithTx = daysByMonth.get(month)?.size || 0;
			const emptyDays = Math.max(0, daysCounted - daysWithTx);
			rows.push({
				month,
				daysInMonth: dim,
				daysCounted,
				daysWithTx,
				emptyDays
			});
		}
		const top = [...rows].sort((a, b) => {
			if (b.emptyDays !== a.emptyDays) return b.emptyDays - a.emptyDays;
			return a.month < b.month ? 1 : a.month > b.month ? -1 : 0;
		}).slice(0, limit);
		const winner = top[0];
		return {
			kind,
			categories: cats ? [...cats] : null,
			windowStart: startMonth,
			windowEnd: endMonth,
			monthCount: rows.length,
			mostEmptyMonth: winner?.month ?? null,
			mostEmptyDays: winner?.emptyDays ?? 0,
			mostEmptyDaysWithTx: winner?.daysWithTx ?? 0,
			columns: "month|emptyDays|daysWithTx|daysCounted|daysInMonth",
			rows: top.map((r) => `${r.month}|${r.emptyDays}|${r.daysWithTx}|${r.daysCounted}|${r.daysInMonth}`).join("\n"),
			note: "emptyDays = daysCounted − distinct days with a matching transaction. For the current month, daysCounted stops at today so future days are not counted as empty. Window starts at the first month with data unless from is set."
		};
	};
	/** Inclusive date range from `from`/`to`; an omitted bound uses the default. */
	rangeOf = (args, defaultFrom, defaultTo) => {
		const from = args.from ? boundOf(args.from, false) : defaultFrom;
		const to = args.to ? boundOf(args.to, true) : defaultTo;
		if (!from || !to) return { error: "from and to must be YYYY-MM-DD or YYYY-MM" };
		if (from > to) return { error: "from must be <= to" };
		return {
			from,
			to
		};
	};
	recordedAt = (ms) => {
		if (!ms) return null;
		return (/* @__PURE__ */ new Date(ms - new Date(ms).getTimezoneOffset() * 6e4)).toISOString().slice(0, 16).replace("T", " ");
	};
	MAX_CANDIDATES = 10;
	/** One of the user's own rows, by id or by date / amount / text. */
	getTransactionDetails = (ctx, args) => {
		const id = String(args.id || "").trim();
		const text = normalizeText(String(args.text || ""));
		const amount = typeof args.amount === "number" ? args.amount : null;
		const date = args.date ? String(args.date).trim() : "";
		if (date && !DATE_ONLY$1.test(date)) return { error: "date must be YYYY-MM-DD" };
		if (!id && !text && amount === null && !date) return { error: "Give an id, or at least one of date, amount and text." };
		const matches = ctx.items.filter((item) => id ? item.id === id : (!date || item.date === date) && (amount === null || Math.abs(item.amount - amount) < .005) && (!text || item.search.includes(text)));
		if (!matches.length) return {
			matched: 0,
			note: "No own transaction matches."
		};
		const categoryOf = (item) => item.kind === "income" ? "income" : categoryLabel(item.cat) || "Uncategorized";
		if (matches.length > 1) return {
			matched: matches.length,
			truncated: matches.length > MAX_CANDIDATES,
			columns: "date|amount|category|description|id",
			candidates: matches.slice(0, MAX_CANDIDATES).map((item) => `${item.date}|${round(item.amount)}|${categoryOf(item)}|${visibleDescription(item.desc, ctx.shareDescriptions)}|${item.id ?? ""}`).join("\n"),
			note: "Several rows match. Ask which one, or call again with its id."
		};
		const item = matches[0];
		return {
			matched: 1,
			id: item.id ?? null,
			kind: item.kind,
			amount: round(item.amount),
			isRefund: item.kind === "expense" && item.amount < 0,
			date: item.date,
			categoryId: item.cat || null,
			category: categoryOf(item),
			description: visibleDescription(item.desc, ctx.shareDescriptions),
			hashtags: extractHashtags(item.desc).map((tag) => `#${tag}`),
			recordedAt: recordedAt(item.createdAt),
			enteredBy: "You",
			note: "recordedAt is when the row was added. Only the user's own rows are readable, so they are always entered by the user. Earlier values of an edited row are not kept."
		};
	};
	/** Income, expenses and net per day, with the running net of the period. */
	getDailySummary = (ctx, args) => {
		const today = localToday();
		const defaultTo = typeof args.from === "string" && args.from.slice(0, 7) > today.slice(0, 7) ? boundOf(args.from.slice(0, 7), true) || today : today;
		const range = rangeOf(args, `${String(args.to || today).slice(0, 7)}-01`, defaultTo);
		if ("error" in range) return range;
		const days = /* @__PURE__ */ new Map();
		for (const item of ctx.items) {
			if (item.date < range.from || item.date > range.to) continue;
			const day = days.get(item.date) || {
				income: 0,
				spent: 0,
				count: 0
			};
			if (item.kind === "income") day.income += item.amount;
			else day.spent += item.amount;
			day.count += 1;
			days.set(item.date, day);
		}
		let income = 0;
		let spent = 0;
		const rows = [...days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, day]) => {
			income += day.income;
			spent += day.spent;
			return `${date}|${round(day.income)}|${round(day.spent)}|${round(day.income - day.spent)}|${round(income - spent)}|${day.count}`;
		});
		const limit = clampLimit$4(args.limit, 62, AI_LIMITS.toolRowsMax);
		const busiest = [...days.entries()].sort((a, b) => b[1].spent - a[1].spent)[0];
		return {
			...range,
			income: round(income),
			spent: round(spent),
			net: round(income - spent),
			daysWithTransactions: rows.length,
			highestSpendDay: busiest && busiest[1].spent > 0 ? `${busiest[0]}|${round(busiest[1].spent)}` : null,
			truncated: rows.length > limit,
			columns: "date|income|spent|net|cumulativeNet|count",
			rows: rows.slice(-limit).join("\n"),
			note: "Days with no transaction are left out. cumulativeNet starts at 0 on the first day of the period; it is not an account balance. When truncated, the latest days are shown and the totals still cover the whole period."
		};
	};
	expenseToolDeclarations = [
		{
			name: "get_transaction_details",
			description: "Everything known about one of the user's own transactions: amount, date, category, description, hashtags, when it was recorded and who entered it. Find it by id (from query_transactions with includeIds), or by date, amount and text. Several matches return a candidate list with ids.",
			parameters: {
				type: "object",
				properties: {
					id: {
						type: "string",
						description: "Row id. Other filters are ignored when set."
					},
					date: {
						type: "string",
						description: "YYYY-MM-DD."
					},
					amount: {
						type: "number",
						description: "Exact amount."
					},
					text: {
						type: "string",
						description: "Part of the description."
					}
				}
			}
		},
		{
			name: "get_daily_summary",
			description: "Income, expenses, net and running net for each day of a period (default: current month so far). Use for day-by-day cash flow. For spending only, aggregate groupBy=day is enough.",
			parameters: {
				type: "object",
				properties: {
					from: {
						type: "string",
						description: "Start YYYY-MM-DD or YYYY-MM."
					},
					to: {
						type: "string",
						description: "End YYYY-MM-DD or YYYY-MM. Default today."
					},
					limit: {
						type: "integer",
						description: "Max days listed, default 62."
					}
				}
			}
		},
		{
			name: "suggest_category",
			description: "Suggest the best expense category for a product or purchase description, using the user's history when possible. Prefer this for \"where should I put X\" / categorization questions. Returns category, confidence, alternative, suggested tags and a prefill payload.",
			parameters: {
				type: "object",
				properties: {
					query: {
						type: "string",
						description: "Product or purchase description, e.g. \"covor\" or \"detergent de rufe\"."
					},
					limit: {
						type: "integer",
						description: "Max similar past expenses to include, default 5."
					}
				},
				required: ["query"]
			}
		},
		{
			name: "prepare_transaction",
			description: "Prepare an expense or income for the Add Transaction / Add Income form from what the user said (\"add 150 for lunch yesterday\" or \"add 15000 salary today\"). Pass kind (expense or income), amount, date (YYYY-MM-DD, resolve \"today\"/\"yesterday\" from TODAY in DATA SUMMARY), description, optional tags and optionally a category id or name (for expenses; suggested from history when omitted). This never saves anything: it shows an add button the user must tap and confirm. Use it only when the user asks to add or record an expense or income.",
			parameters: {
				type: "object",
				properties: {
					kind: {
						type: "string",
						enum: ["expense", "income"],
						description: "Default expense. Use income for salary/bonus/income."
					},
					amount: {
						type: "number",
						description: "Amount in the user currency, positive."
					},
					date: {
						type: "string",
						description: "YYYY-MM-DD. Omit to use today."
					},
					description: {
						type: "string",
						description: "Short description, e.g. \"lunch\" or \"salary\"."
					},
					category: {
						type: "string",
						description: "Optional expense category id from CATEGORIES or its name. Ignored for income."
					},
					tags: {
						type: "array",
						items: { type: "string" },
						description: "Optional hashtags (with or without #) to attach to the description."
					}
				}
			}
		},
		{
			name: "list_category_tags",
			description: "Active hashtag/tag suggestions per expense category (or one category, or income tags). Use when suggesting tags to attach, or when the user asks which tags exist for a category or for income.",
			parameters: {
				type: "object",
				properties: {
					category: {
						type: "string",
						description: "Optional category id/name from CATEGORIES, or \"income\" for income tags. Omit for all."
					},
					includeIncome: {
						type: "boolean",
						description: "Include income tags alongside expense categories when category is omitted. Default false."
					}
				}
			}
		},
		{
			name: "find_similar_expenses",
			description: "Find past expenses similar to a description (fuzzy match). Use for \"have I bought something like this\" or to ground a category suggestion in concrete rows.",
			parameters: {
				type: "object",
				properties: {
					query: {
						type: "string",
						description: "Description to match, e.g. \"covor\" or \"kaufland\"."
					},
					categories: {
						type: "array",
						items: { type: "string" },
						description: "Optional category ids to restrict the search."
					},
					minScore: {
						type: "number",
						description: "Minimum similarity 0–1, default 0.35."
					},
					limit: {
						type: "integer",
						description: "Max rows, default 10."
					}
				},
				required: ["query"]
			}
		},
		{
			name: "detect_recurring",
			description: "Detect likely recurring expenses / subscriptions: same description or tags repeating across months with a stable amount. Prefer this over guessing from aggregate.",
			parameters: {
				type: "object",
				properties: {
					months: {
						type: "integer",
						description: "Lookback window in months, default 18."
					},
					minMonths: {
						type: "integer",
						description: "Minimum distinct months required, default 3."
					},
					limit: {
						type: "integer",
						description: "Max candidates, default 15."
					}
				}
			}
		},
		{
			name: "find_spending_gaps",
			description: "Longest stretches with no transactions over the whole history (or a period): the longest gap in days with the transaction days on each side, the current gap since the last transaction, and the top gaps. Use for \"longest period without any transaction\", \"how many days in a row without spending\", \"when did I have nothing recorded\". Optional categories (ids) restrict to those categories on the user's own rows — for household shared-category gaps prefer find_family_spending_gaps when available. Exact, computed from every row; do not estimate from monthly totals. Aggregates only.",
			parameters: {
				type: "object",
				properties: {
					kind: {
						type: "string",
						enum: [
							"any",
							"expense",
							"income"
						],
						description: "Which rows count as a transaction. Default any."
					},
					categories: {
						type: "array",
						items: { type: "string" },
						description: "Optional category ids. Use shared category ids from FAMILY BUDGET for gaps on common categories in the user's own transactions."
					},
					from: {
						type: "string",
						description: "Start YYYY-MM or YYYY-MM-DD. Default: whole history."
					},
					to: {
						type: "string",
						description: "End YYYY-MM or YYYY-MM-DD. Default: today."
					},
					limit: {
						type: "integer",
						description: "Top gaps to list, default 5, max 20."
					}
				}
			}
		},
		{
			name: "rank_empty_days_by_month",
			description: "Rank months by how many calendar days had no matching transaction (default: expenses). Returns the month with the most empty days, plus a ranking. Use for \"which month had the most days without expenses\", \"luna cu cele mai multe zile fără cheltuieli\". Exact from every row; do not guess from monthly totals. Optional categories filter. Window starts at the first month with data unless from is set; the current month only counts days up to today.",
			parameters: {
				type: "object",
				properties: {
					kind: {
						type: "string",
						enum: [
							"expense",
							"income",
							"any"
						],
						description: "Which rows count. Default expense."
					},
					categories: {
						type: "array",
						items: { type: "string" },
						description: "Optional category ids to restrict which transactions count."
					},
					from: {
						type: "string",
						description: "Start YYYY-MM or YYYY-MM-DD. Default: first month with data."
					},
					to: {
						type: "string",
						description: "End YYYY-MM or YYYY-MM-DD. Default: today."
					},
					limit: {
						type: "integer",
						description: "Top months to list, default 12, max 36."
					}
				}
			}
		}
	];
	expenseToolExecutors = {
		get_transaction_details: getTransactionDetails,
		get_daily_summary: getDailySummary,
		suggest_category: suggestCategory,
		prepare_transaction: prepareTransaction,
		list_category_tags: listCategoryTags,
		find_similar_expenses: findSimilarExpenses,
		detect_recurring: detectRecurring,
		find_spending_gaps: findSpendingGaps,
		rank_empty_days_by_month: rankEmptyDaysByMonth
	};
	EXPENSE_TOOL_LABELS = {
		get_transaction_details: "Opening the transaction",
		get_daily_summary: "Summarizing the days",
		suggest_category: "Suggesting a category",
		prepare_transaction: "Preparing the expense",
		list_category_tags: "Listing category tags",
		find_similar_expenses: "Finding similar expenses",
		detect_recurring: "Detecting recurring expenses",
		find_spending_gaps: "Finding the longest gap without transactions",
		rank_empty_days_by_month: "Ranking months by empty days"
	};
}));
// src/ai/tools/familyTools.ts
var CACHE_TTL_MS, MAX_ACTIVITY, MAX_DAILY_ROWS, MAX_DAILY_MONTHS, dailyCache, cache, memberLabel, shiftMonth$2, ok, fetchRemote, buildSnapshot, hasActiveFamilyMembership, loadFamilyAiContext, SOURCE_NOTES, withSource, labelFor, categoryName$1, monthSpendByCategory, goalRows, formatFamilySummary, requireFamily, MONTH$1, parseMonth$1, parseRange, allTimeMonthRange, parseSharedTotalsRange, resolveCategoryId, resolveMember, getFamilyOverview, getFamilySharedTotals, getFamilyMemberContribution, getFamilyGoals, getFamilyIncome, monthsBetween$1, loadDailyRows, getFamilyDailySpend, getFamilyMemberDetails, queryMemberTransactions, detailOf, getFamilyActivity, DAY_MS$2, DATE_ONLY, dayNumber, dateOfDayNumber, findFamilySpendingGaps, familyToolDeclarations, familyToolExecutors, FAMILY_TOOL_LABELS;
var init_familyTools = __esmMin((() => {
	init_authStorage();
	init_model();
	init_familyTotals();
	init_encryptionState();
	init_data$1();
	init_data();
	init_expenseTools();
	CACHE_TTL_MS = 6e4;
	MAX_ACTIVITY = 50;
	MAX_DAILY_ROWS = 200;
	/** Daily rows are fetched per month on demand, then kept briefly. */
	MAX_DAILY_MONTHS = 24;
	dailyCache = /* @__PURE__ */ new Map();
	cache = null;
	memberLabel = (m, myUid) => {
		const isYou = m.user_id === myUid;
		const display = (m.display_name || "").trim();
		const email = (m.email || "").trim();
		const name = (m.name || "").trim();
		return {
			userId: m.user_id,
			label: isYou ? "You" : display || email || name || `${m.user_id.slice(0, 8)}…`,
			role: m.role,
			isYou
		};
	};
	shiftMonth$2 = (month, delta) => {
		const [y, m] = month.split("-").map(Number);
		const d = new Date(y, m - 1 + delta, 1);
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
	};
	ok = (result) => result.success && result.data ? result.data : null;
	fetchRemote = async (encrypted) => {
		const session = getSession();
		const token = getStoredToken() || session?.token;
		if (!session?.uid || !token) return null;
		const provider = getDataProvider();
		provider.configure(token);
		const house = await getHouseholdCached();
		if (!house.success || !house.data) return null;
		const household = house.data;
		const activityPromise = provider.listHouseholdActivity();
		if (encrypted) return {
			household,
			totals: null,
			memberTotals: [],
			incomeTotals: [],
			incomeMemberTotals: [],
			activity: ok(await activityPromise) ?? []
		};
		const [totals, members, income, incomeMembers, activity] = await Promise.all([
			provider.listFamilyCategoryTotals(),
			provider.listFamilyCategoryMemberTotals(),
			provider.listFamilyIncomeTotals(),
			provider.listFamilyIncomeMemberTotals(),
			activityPromise
		]);
		return {
			household,
			totals: ok(totals),
			memberTotals: ok(members) ?? [],
			incomeTotals: ok(income) ?? [],
			incomeMemberTotals: ok(incomeMembers) ?? [],
			activity: ok(activity) ?? []
		};
	};
	/** Same decision table as `loadFamilySharedTotals` in the Family charts. */
	buildSnapshot = (remote, items, encrypted, myUid) => {
		const { household } = remote;
		const sharedCategoryIds = (household.shared_categories || []).map(String);
		const local = sharedTotalsFromItems(items, new Set(sharedCategoryIds)).map((item) => ({
			category_id: item.cat,
			month: item.month,
			total: item.amount
		}));
		let totalsSource;
		let categoryTotals;
		if (encrypted) {
			totalsSource = "encryption_local";
			categoryTotals = local;
		} else {
			const rows = remote.totals;
			const hasRpcSpend = !!rows?.some((row) => Number(row.total) > 0);
			if (rows && (hasRpcSpend || rows.length === 0 && local.length === 0)) {
				totalsSource = "rpc";
				categoryTotals = rows.filter((row) => row.month?.length === 7 && row.total > 0);
			} else {
				totalsSource = "personal_fallback";
				categoryTotals = local;
			}
		}
		const rpc = totalsSource === "rpc";
		return {
			householdId: household.id,
			name: household.name || "Family",
			myRole: household.my_role || "member",
			myUid,
			sharedCategoryIds,
			members: (household.members || []).map((m) => memberLabel(m, myUid)),
			categoryTotals,
			memberTotals: rpc ? remote.memberTotals : [],
			incomeTotals: encrypted ? [] : remote.incomeTotals,
			incomeMemberTotals: encrypted ? [] : remote.incomeMemberTotals,
			goals: household.goals || [],
			invites: (household.invites || []).filter((invite) => invite.status === "pending"),
			activity: remote.activity,
			totalsSource
		};
	};
	/** True when the user belongs to a real household (owner or member). */
	hasActiveFamilyMembership = (family) => {
		if (!family?.householdId) return false;
		return family.members.some((m) => m.isYou);
	};
	/**
	* Prefetch family aggregates for the AI (Supabase household only). The server
	* part is cached ~60s; the local fallback follows the current `items`.
	* Returns null when the user has no household / is not a member.
	*/
	loadFamilyAiContext = async (items) => {
		if (getDataProviderKind() !== "supabase") return null;
		const session = getSession();
		if (!session?.uid) return null;
		const encrypted = getEncryptionSnapshot().status === "on";
		const now = Date.now();
		let remote;
		if (cache && cache.uid === session.uid && cache.encrypted === encrypted && now - cache.at < CACHE_TTL_MS) remote = cache.remote;
		else {
			try {
				remote = await fetchRemote(encrypted);
			} catch {
				remote = null;
			}
			cache = {
				uid: session.uid,
				encrypted,
				at: now,
				remote
			};
		}
		if (!remote) return null;
		const snapshot = buildSnapshot(remote, items, encrypted, session.uid);
		return hasActiveFamilyMembership(snapshot) ? snapshot : null;
	};
	SOURCE_NOTES = {
		personal_fallback: "Family totals are not available from the server right now, so these figures only include the user's own spending in shared categories. Say so; do not present them as the household total.",
		encryption_local: "Encryption is on, so other members' amounts cannot be read. These figures only include the user's own spending in shared categories. Say so; do not present them as the household total."
	};
	/** Adds the data source (and a caveat when it is not the household total) to a result. */
	withSource = (family, result) => {
		if (family.totalsSource === "rpc") return {
			dataSource: "household",
			...result
		};
		return {
			dataSource: "own_spend_only",
			dataSourceNote: SOURCE_NOTES[family.totalsSource],
			...result
		};
	};
	labelFor = (family, userId) => family.members.find((m) => m.userId === userId)?.label || `${String(userId).slice(0, 8)}…`;
	categoryName$1 = (id) => categoryLabel(id) || (id && id !== "0" ? id : "uncategorized");
	monthSpendByCategory = (family, month) => {
		const byCat = /* @__PURE__ */ new Map();
		for (const row of family.categoryTotals) {
			if (row.month !== month) continue;
			byCat.set(row.category_id, (byCat.get(row.category_id) || 0) + row.total);
		}
		return byCat;
	};
	goalRows = (family, month) => {
		const spent = monthSpendByCategory(family, month);
		const pace = monthPaceForView(month, localToday());
		return family.goals.map((goal) => {
			const limit = Number(goal.monthly_limit) || 0;
			const used = spent.get(goal.category_id) || 0;
			const ratio = limit > 0 ? used / limit : 0;
			return {
				categoryId: goal.category_id,
				limit,
				spent: used,
				remaining: limit - used,
				ratio,
				status: budgetStatus(ratio, pace)
			};
		}).sort((a, b) => b.ratio - a.ratio);
	};
	formatFamilySummary = (family) => {
		const cats = family.sharedCategoryIds.map((id) => categoryLabel(id) || id).filter(Boolean);
		const month = localToday().slice(0, 7);
		let monthTotal = 0;
		for (const row of family.categoryTotals) if (row.month === month) monthTotal += row.total;
		const members = family.members.map((m) => `${m.label} (${m.role}${m.isYou ? ", you" : ""})`).join("; ");
		const lines = [
			"FAMILY BUDGET (shared categories only — combined totals, no partner transaction details):",
			`Household: ${family.name}`,
			`Your role: ${family.myRole}`,
			`Members: ${members || "—"}`,
			`Shared categories: ${cats.join(", ") || "none"}`,
			`This month (${month}) shared total: ${round(monthTotal)}${family.totalsSource === "rpc" ? "" : " (YOUR OWN spend only, see note)"}`
		];
		if (family.totalsSource !== "rpc") lines.push(`NOTE: ${SOURCE_NOTES[family.totalsSource]}`);
		if (family.goals.length) {
			const over = goalRows(family, month).filter((row) => row.status === "over");
			lines.push(`Family goals (monthly limits): ${family.goals.length}; over the limit this month: ${over.length ? over.map((row) => categoryName$1(row.categoryId)).join(", ") : "none"}. Use get_family_goals for details.`);
		}
		if (family.invites.length) lines.push(`Pending invites: ${family.invites.length}.`);
		return lines.join("\n");
	};
	requireFamily = (ctx) => {
		if (!hasActiveFamilyMembership(ctx.family)) return { error: "Family budget is not active for this account (no household, or you are not a member)." };
		return ctx.family;
	};
	MONTH$1 = /^\d{4}-\d{2}$/;
	parseMonth$1 = (value, fallback) => {
		if (value == null || value === "") return fallback;
		const month = String(value).slice(0, 7);
		if (!MONTH$1.test(month)) return { error: "month must be YYYY-MM" };
		return month;
	};
	/** `month`, or `from`/`to` (either may be omitted), defaulting to the current month. */
	parseRange = (args, current) => {
		if (args.from || args.to) {
			const start = String(args.from || args.to).slice(0, 7);
			const end = String(args.to || args.from).slice(0, 7);
			if (!MONTH$1.test(start) || !MONTH$1.test(end)) return { error: "from/to must be YYYY-MM" };
			return start <= end ? {
				start,
				end
			} : {
				start: end,
				end: start
			};
		}
		const month = parseMonth$1(args.month, current);
		if (typeof month !== "string") return month;
		return {
			start: month,
			end: month
		};
	};
	/** Earliest–latest month present in family aggregates (else `fallback`). */
	allTimeMonthRange = (family, fallback) => {
		let start = "";
		let end = "";
		const consider = (month) => {
			if (!MONTH$1.test(month)) return;
			if (!start || month < start) start = month;
			if (!end || month > end) end = month;
		};
		for (const row of family.categoryTotals) consider(row.month);
		for (const row of family.memberTotals) consider(row.month);
		if (!start || !end) return {
			start: fallback,
			end: fallback
		};
		if (end > fallback) end = fallback;
		return {
			start,
			end
		};
	};
	/**
	* For shared totals: explicit month/from/to, otherwise the full history
	* covered by the household aggregates (all-time).
	*/
	parseSharedTotalsRange = (family, args, current) => {
		if (args.from || args.to || args.month != null && String(args.month).trim() !== "") return parseRange(args, current);
		return allTimeMonthRange(family, current);
	};
	resolveCategoryId = (family, raw) => {
		const needle = String(raw || "").trim();
		if (!needle) return { error: "category is required" };
		if (new Set(family.sharedCategoryIds).has(needle)) return needle;
		const norm = normalizeText(needle);
		for (const id of family.sharedCategoryIds) {
			const label = categoryLabel(id);
			if (normalizeText(label) === norm || normalizeText(label).includes(norm)) return id;
		}
		return { error: `Unknown shared category "${needle}". Use a shared category id or name. Available: ${family.sharedCategoryIds.map((id) => `${id}=${categoryLabel(id) || id}`).join(", ")}` };
	};
	resolveMember = (family, raw) => {
		const needle = normalizeText(String(raw || ""));
		const mine = [
			"me",
			"my",
			"you",
			"eu",
			"mine"
		];
		const found = family.members.find((m) => mine.includes(needle) && m.isYou || normalizeText(m.label) === needle || normalizeText(m.label).includes(needle));
		if (found) return found;
		return { error: `Unknown member "${String(raw)}". Members: ${family.members.map((m) => m.label).join(", ")}` };
	};
	getFamilyOverview = (ctx, _args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		const month = localToday().slice(0, 7);
		let monthTotal = 0;
		const byCat = {};
		for (const row of family.categoryTotals) {
			if (row.month !== month) continue;
			monthTotal += row.total;
			byCat[row.category_id] = (byCat[row.category_id] || 0) + row.total;
		}
		return withSource(family, {
			name: family.name,
			yourRole: family.myRole,
			members: family.members.map((m) => ({
				label: m.label,
				role: m.role,
				isYou: m.isYou
			})),
			sharedCategories: family.sharedCategoryIds.map((id) => ({
				id,
				name: categoryLabel(id) || id
			})),
			goalCount: family.goals.length,
			pendingInvites: family.invites.length,
			currentMonth: month,
			currentMonthTotal: round(monthTotal),
			currentMonthByCategory: Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([id, total]) => `${categoryLabel(id) || id}|${round(total)}`).join("\n"),
			columns: "category|amount"
		});
	};
	getFamilySharedTotals = (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		const current = localToday().slice(0, 7);
		const range = parseSharedTotalsRange(family, args, current);
		if ("error" in range) return range;
		const { start, end } = range;
		const cats = Array.isArray(args.categories) && args.categories.length ? new Set(args.categories.map(String)) : null;
		const inRange = (month, category) => month >= start && month <= end && (!cats || cats.has(category));
		const filtered = family.categoryTotals.filter((row) => inRange(row.month, row.category_id));
		const total = filtered.reduce((s, r) => s + r.total, 0);
		const monthCount = new Set(filtered.map((row) => row.month)).size;
		const base = {
			from: start,
			to: end,
			total: round(total),
			monthCount,
			monthlyAverage: monthCount ? round(total / monthCount) : 0
		};
		const groupBy = args.groupBy === "month" || args.groupBy === "category" || args.groupBy === "member" ? args.groupBy : start === end ? "category" : "monthCategory";
		if (groupBy === "member") {
			if (!family.memberTotals.length) return withSource(family, {
				...base,
				columns: "member|amount",
				rows: "",
				note: "Per-member totals are not available for this data source."
			});
			const byMember = /* @__PURE__ */ new Map();
			for (const row of family.memberTotals) {
				if (!inRange(row.month, row.category_id)) continue;
				byMember.set(row.user_id, (byMember.get(row.user_id) || 0) + row.total);
			}
			return withSource(family, {
				...base,
				columns: "member|amount",
				rows: [...byMember.entries()].sort((a, b) => b[1] - a[1]).map(([uid, amount]) => `${labelFor(family, uid)}|${round(amount)}`).join("\n")
			});
		}
		const group = /* @__PURE__ */ new Map();
		for (const row of filtered) {
			const key = groupBy === "month" ? row.month : groupBy === "category" ? categoryLabel(row.category_id) || row.category_id : `${row.month}|${categoryLabel(row.category_id) || row.category_id}`;
			group.set(key, (group.get(key) || 0) + row.total);
		}
		const entries = [...group.entries()];
		if (groupBy === "category") entries.sort((a, b) => b[1] - a[1]);
		else entries.sort((a, b) => a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0);
		return withSource(family, {
			...base,
			columns: groupBy === "month" ? "month|amount" : groupBy === "category" ? "category|amount" : "month|category|amount",
			rows: entries.map(([key, amount]) => `${key}|${round(amount)}`).join("\n")
		});
	};
	getFamilyMemberContribution = (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		const catOrErr = resolveCategoryId(family, args.category);
		if (typeof catOrErr !== "string") return catOrErr;
		const categoryId = catOrErr;
		const monthParsed = parseMonth$1(args.month, "");
		if (typeof monthParsed !== "string") return monthParsed;
		const month = monthParsed;
		const totals = /* @__PURE__ */ new Map();
		if (family.totalsSource === "rpc") for (const row of family.memberTotals) {
			if (row.category_id !== categoryId) continue;
			if (month && row.month !== month) continue;
			totals.set(row.user_id, (totals.get(row.user_id) || 0) + row.total);
		}
		else for (const row of family.categoryTotals) {
			if (row.category_id !== categoryId) continue;
			if (month && row.month !== month) continue;
			totals.set(family.myUid, (totals.get(family.myUid) || 0) + row.total);
		}
		const rows = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([uid, amount]) => `${labelFor(family, uid)}|${round(amount)}`);
		const total = [...totals.values()].reduce((s, n) => s + n, 0);
		return withSource(family, {
			categoryId,
			category: categoryLabel(categoryId) || categoryId,
			month: month || "all",
			total: round(total),
			columns: "member|amount",
			rows: rows.join("\n")
		});
	};
	getFamilyGoals = (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		const month = parseMonth$1(args.month, localToday().slice(0, 7));
		if (typeof month !== "string") return month;
		if (!family.goals.length) return withSource(family, {
			goalCount: 0,
			note: "The household has no family goals (monthly limits per shared category)."
		});
		const rows = goalRows(family, month);
		return withSource(family, {
			month,
			goalCount: rows.length,
			overCount: rows.filter((row) => row.status === "over").length,
			monthElapsed: round(monthPaceForView(month, localToday()), 2),
			columns: "category|limit|spent|remaining|usedPercent|status",
			rows: rows.map((row) => `${categoryName$1(row.categoryId)}|${round(row.limit)}|${round(row.spent)}|${round(row.remaining)}|${round(row.ratio * 100, 0)}|${row.status}`).join("\n"),
			statusMeaning: "ok = on track, ahead = spending faster than the month is passing, over = limit exceeded."
		});
	};
	getFamilyIncome = (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		if (family.totalsSource === "encryption_local") return { error: "Family income is not readable while encryption is on (other members' amounts are encrypted)." };
		const range = parseRange(args, localToday().slice(0, 7));
		if ("error" in range) return range;
		const { start, end } = range;
		const rows = family.incomeTotals.filter((row) => row.month >= start && row.month <= end);
		const total = rows.reduce((s, r) => s + r.total, 0);
		const byCat = /* @__PURE__ */ new Map();
		for (const row of rows) byCat.set(row.category_id, (byCat.get(row.category_id) || 0) + row.total);
		const byMember = /* @__PURE__ */ new Map();
		for (const row of family.incomeMemberTotals) {
			if (row.month < start || row.month > end) continue;
			byMember.set(row.user_id, (byMember.get(row.user_id) || 0) + row.total);
		}
		const memberSum = [...byMember.values()].reduce((s, n) => s + n, 0);
		return withSource(family, {
			from: start,
			to: end,
			total: round(total),
			columns: "category|amount",
			rows: [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([id, amount]) => `${categoryName$1(id)}|${round(amount)}`).join("\n"),
			memberColumns: "member|amount|sharePercent",
			memberRows: [...byMember.entries()].sort((a, b) => b[1] - a[1]).map(([uid, amount]) => `${labelFor(family, uid)}|${round(amount)}|${memberSum ? round(amount / memberSum * 100, 1) : 0}`).join("\n")
		});
	};
	/** Months from `start` to `end` inclusive (YYYY-MM). */
	monthsBetween$1 = (start, end) => {
		const months = [];
		for (let m = start; m <= end && months.length <= MAX_DAILY_MONTHS;) {
			months.push(m);
			m = shiftMonth$2(m, 1);
		}
		return months;
	};
	/** Daily household rows for the given months, fetched on demand and cached briefly. */
	loadDailyRows = async (family, months) => {
		const provider = getDataProvider();
		const token = getStoredToken() || getSession()?.token;
		if (token) provider.configure(token);
		const now = Date.now();
		const failed = [];
		return {
			rows: (await Promise.all(months.map(async (month) => {
				const key = `${family.myUid}|${month}`;
				const hit = dailyCache.get(key);
				if (hit && now - hit.at < CACHE_TTL_MS) return hit.rows;
				try {
					const result = await provider.listFamilyCategoryDailyTotals(month);
					const rows = ok(result);
					if (!rows) {
						failed.push(month);
						return [];
					}
					dailyCache.set(key, {
						at: now,
						rows
					});
					return rows;
				} catch {
					failed.push(month);
					return [];
				}
			}))).flat(),
			failed
		};
	};
	getFamilyDailySpend = async (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		if (family.totalsSource !== "rpc") return withSource(family, { error: "Daily family spend needs the household totals, which are unavailable for this data source." });
		const day = typeof args.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.day) ? args.day : "";
		const current = localToday().slice(0, 7);
		const range = day ? {
			start: day.slice(0, 7),
			end: day.slice(0, 7)
		} : parseRange(args, current);
		if ("error" in range) return range;
		const months = monthsBetween$1(range.start, range.end);
		if (months.length > MAX_DAILY_MONTHS) return { error: `Daily data is limited to ${MAX_DAILY_MONTHS} months at a time. Narrow from/to.` };
		let member = null;
		if (args.member) {
			const found = resolveMember(family, args.member);
			if ("error" in found) return found;
			member = found;
		}
		let categoryId = "";
		if (args.category) {
			const found = resolveCategoryId(family, args.category);
			if (typeof found !== "string") return found;
			categoryId = found;
		}
		const loaded = await loadDailyRows(family, months);
		if (loaded.failed.length === months.length) return { error: `Daily family data could not be loaded for ${loaded.failed.join(", ")}.` };
		const rows = loaded.rows.filter((row) => (!day || row.day === day) && (!member || row.user_id.toLowerCase() === member.userId.toLowerCase()) && (!categoryId || row.category_id === categoryId));
		const groupBy = args.groupBy === "member" || args.groupBy === "category" || args.groupBy === "entry" ? args.groupBy : "day";
		const grouped = /* @__PURE__ */ new Map();
		const perDay = /* @__PURE__ */ new Map();
		for (const row of rows) {
			const key = groupBy === "member" ? labelFor(family, row.user_id) : groupBy === "category" ? categoryName$1(row.category_id) : groupBy === "entry" ? `${row.day}|${labelFor(family, row.user_id)}|${categoryName$1(row.category_id)}` : row.day;
			grouped.set(key, (grouped.get(key) || 0) + row.total);
			perDay.set(row.day, (perDay.get(row.day) || 0) + row.total);
		}
		const total = rows.reduce((s, r) => s + r.total, 0);
		const busiest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0];
		const entries = [...grouped.entries()].sort((a, b) => groupBy === "day" ? a[0] < b[0] ? 1 : -1 : groupBy === "entry" ? b[0].slice(0, 10).localeCompare(a[0].slice(0, 10)) || b[1] - a[1] : b[1] - a[1]);
		return withSource(family, {
			from: months[0],
			to: months[months.length - 1],
			day: day || null,
			total: round(total),
			daysWithSpend: perDay.size,
			busiestDay: busiest ? `${busiest[0]}|${round(busiest[1])}` : null,
			groupedBy: groupBy,
			columns: groupBy === "entry" ? "day|enteredBy|category|amount" : `${groupBy}|amount`,
			truncated: entries.length > MAX_DAILY_ROWS,
			...groupBy === "entry" && { entryNote: "Each row is the total a member entered that day in a category, not a single transaction. Descriptions of other members are not available." },
			...loaded.failed.length && { note: `Could not load ${loaded.failed.join(", ")}; those months are missing from the figures.` },
			rows: entries.slice(0, MAX_DAILY_ROWS).map(([key, amount]) => `${key}|${round(amount)}`).join("\n")
		});
	};
	/** One member's shared spend and shared income. Aggregates only. */
	getFamilyMemberDetails = (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		if (!String(args.member || "").trim()) return { error: "member is required" };
		const member = resolveMember(family, args.member);
		if ("error" in member) return member;
		if (family.totalsSource !== "rpc") return withSource(family, { error: "Member details need the household totals, which are unavailable for this data source." });
		const range = parseSharedTotalsRange(family, args, localToday().slice(0, 7));
		if ("error" in range) return range;
		const isMember = (id) => id.toLowerCase() === member.userId.toLowerCase();
		const inRange = (row) => row.month >= range.start && row.month <= range.end;
		const sum = (rows) => rows.reduce((s, r) => s + r.total, 0);
		const percent = (part, whole) => whole > 0 ? round(part / whole * 100, 1) : null;
		const spendAll = family.memberTotals.filter(inRange);
		const spend = spendAll.filter((row) => isMember(row.user_id));
		const incomeAll = family.incomeMemberTotals.filter(inRange);
		const income = incomeAll.filter((row) => isMember(row.user_id));
		const group = (rows, keyOf) => {
			const map = /* @__PURE__ */ new Map();
			for (const row of rows) map.set(keyOf(row), (map.get(keyOf(row)) || 0) + row.total);
			return map;
		};
		const byCategory = group(spend, (row) => row.category_id);
		const householdByCategory = group(spendAll, (row) => row.category_id);
		const spendByMonth = group(spend, (row) => row.month);
		const incomeByMonth = group(income, (row) => row.month);
		const months = [.../* @__PURE__ */ new Set([...spendByMonth.keys(), ...incomeByMonth.keys()])].sort().reverse();
		return withSource(family, {
			member: member.label,
			role: member.role,
			from: range.start,
			to: range.end,
			sharedSpend: round(sum(spend)),
			shareOfHouseholdSpendPercent: percent(sum(spend), sum(spendAll)),
			sharedIncome: round(sum(income)),
			shareOfHouseholdIncomePercent: percent(sum(income), sum(incomeAll)),
			categoryColumns: "category|amount|shareOfHouseholdCategoryPercent",
			categories: [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([id, total]) => `${categoryName$1(id)}|${round(total)}|${percent(total, householdByCategory.get(id) || 0) ?? "n/a"}`).join("\n"),
			truncated: months.length > MAX_DAILY_ROWS,
			monthColumns: "month|sharedSpend|sharedIncome",
			months: months.slice(0, MAX_DAILY_ROWS).map((month) => `${month}|${round(spendByMonth.get(month) || 0)}|${round(incomeByMonth.get(month) || 0)}`).join("\n"),
			note: "Shared categories and shared income only. Personal spending of members is private and not included."
		});
	};
	/**
	* Own rows for the user; for other members only what they entered per day and
	* shared category, because their single transactions are private.
	*/
	queryMemberTransactions = async (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		const wanted = String(args.member || "").trim();
		const found = wanted ? resolveMember(family, wanted) : null;
		if (found && "error" in found) return found;
		const member = found;
		const min = typeof args.minAmount === "number" ? args.minAmount : -1e400;
		const max = typeof args.maxAmount === "number" ? args.maxAmount : 1e400;
		const limit = clampLimit$4(args.limit, 50, MAX_DAILY_ROWS);
		const today = localToday();
		if (member?.isYou) {
			const range = rangeOf(args, "0000-01-01", "9999-12-31");
			if ("error" in range) return range;
			const categoryId = resolveCategoryArg(args.category);
			if (args.category && !categoryId) return { error: `Unknown category "${String(args.category).slice(0, 40)}".` };
			const rows = (ctx.items ?? []).filter((i) => i.kind === "expense" && i.date >= range.from && i.date <= range.to && (!categoryId || i.cat === categoryId) && i.amount >= min && i.amount <= max);
			const share = ctx.shareDescriptions !== false;
			return {
				member: member.label,
				detail: "transactions",
				from: args.from ? range.from : null,
				to: args.to ? range.to : null,
				total: round(rows.reduce((sum, i) => sum + i.amount, 0)),
				matched: rows.length,
				truncated: rows.length > limit,
				columns: "date|amount|category|description|id",
				rows: rows.slice(0, limit).map((i) => `${i.date}|${round(i.amount)}|${categoryName$1(i.cat)}|${visibleDescription(i.desc, share)}|${i.id ?? ""}`).join("\n"),
				note: "The user's own expenses in all categories, newest first."
			};
		}
		if (family.totalsSource !== "rpc") return withSource(family, { error: "Entries of other members need the household totals, which are unavailable for this data source." });
		const range = rangeOf(args, `${shiftMonth$2(today.slice(0, 7), -2)}-01`, today);
		if ("error" in range) return range;
		let categoryId = "";
		if (args.category) {
			const shared = resolveCategoryId(family, args.category);
			if (typeof shared !== "string") return shared;
			categoryId = shared;
		}
		const months = monthsBetween$1(range.from.slice(0, 7), range.to.slice(0, 7));
		if (months.length > MAX_DAILY_MONTHS) return { error: `Daily data is limited to ${MAX_DAILY_MONTHS} months at a time. Narrow from/to.` };
		const loaded = await loadDailyRows(family, months);
		if (loaded.failed.length) return { error: `Family data could not be loaded for ${loaded.failed.join(", ")}. Try again.` };
		const rows = loaded.rows.filter((row) => row.day >= range.from && row.day <= range.to && (!member || row.user_id.toLowerCase() === member.userId.toLowerCase()) && (!categoryId || row.category_id === categoryId) && row.total >= min && row.total <= max).sort((a, b) => b.day.localeCompare(a.day) || b.total - a.total);
		const perMember = /* @__PURE__ */ new Map();
		for (const row of rows) {
			const label = labelFor(family, row.user_id);
			perMember.set(label, (perMember.get(label) || 0) + row.total);
		}
		return withSource(family, {
			member: member?.label ?? "all",
			detail: "daily_totals",
			...range,
			category: categoryId ? categoryName$1(categoryId) : null,
			total: round(rows.reduce((sum, row) => sum + row.total, 0)),
			memberColumns: "member|amount",
			members: [...perMember.entries()].sort((a, b) => b[1] - a[1]).map(([label, total]) => `${label}|${round(total)}`).join("\n"),
			matched: rows.length,
			truncated: rows.length > limit,
			columns: "day|enteredBy|category|amount",
			rows: rows.slice(0, limit).map((row) => `${row.day}|${labelFor(family, row.user_id)}|${categoryName$1(row.category_id)}|${round(row.total)}`).join("\n"),
			note: "Shared categories only. Each row is the total a member entered that day in a category; amount filters apply to that total. What exactly was bought is private: say so instead of guessing."
		});
	};
	detailOf = (payload) => {
		if (!payload) return "";
		return Object.entries(payload).filter(([, value]) => [
			"string",
			"number",
			"boolean"
		].includes(typeof value)).slice(0, 4).map(([key, value]) => `${key}=${String(value).slice(0, 40).replace(/\|/g, "/")}`).join(" ");
	};
	getFamilyActivity = (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		const n = Math.floor(Number(args.limit));
		const limit = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_ACTIVITY) : 20;
		return {
			eventColumns: "date|event|actor|detail",
			events: [...family.activity].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit).map((event) => `${event.created_at.slice(0, 16)}|${event.event_type}|${event.actor_id ? labelFor(family, event.actor_id) : "system"}|${detailOf(event.payload)}`).join("\n"),
			pendingInviteCount: family.invites.length,
			inviteColumns: "email|invitedBy|created|expires",
			pendingInvites: family.invites.map((invite) => `${invite.email}|${labelFor(family, invite.invited_by)}|${(invite.created_at || "").slice(0, 10)}|${(invite.expires_at || "").slice(0, 10)}`).join("\n")
		};
	};
	DAY_MS$2 = 864e5;
	DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
	dayNumber = (date) => {
		const [y, m, d] = date.split("-").map(Number);
		return Math.round(Date.UTC(y, m - 1, d) / DAY_MS$2);
	};
	dateOfDayNumber = (n) => (/* @__PURE__ */ new Date(n * DAY_MS$2)).toISOString().slice(0, 10);
	/**
	* Longest stretches with no household spend on shared categories, from daily
	* aggregates (not estimated from monthly totals).
	*/
	findFamilySpendingGaps = async (ctx, args) => {
		const family = requireFamily(ctx);
		if ("error" in family) return family;
		if (family.totalsSource !== "rpc") return withSource(family, { error: "Family spending gaps need household daily totals, which are unavailable for this data source. Use find_spending_gaps with the shared category ids on the user's own transactions instead." });
		const current = localToday().slice(0, 7);
		const today = localToday();
		const range = args.from || args.to || args.month != null && String(args.month).trim() !== "" ? parseRange(args, current) : allTimeMonthRange(family, current);
		if ("error" in range) return range;
		let months = monthsBetween$1(range.start, range.end);
		let truncatedWindow = false;
		if (months.length > MAX_DAILY_MONTHS) {
			months = months.slice(-24);
			truncatedWindow = true;
		}
		if (!months.length) return withSource(family, {
			transactionDays: 0,
			note: "No shared-category months in this period."
		});
		let categoryId = "";
		if (args.category) {
			const found = resolveCategoryId(family, args.category);
			if (typeof found !== "string") return found;
			categoryId = found;
		}
		let member = null;
		if (args.member) {
			const found = resolveMember(family, args.member);
			if ("error" in found) return found;
			member = found;
		}
		const n = Math.floor(Number(args.limit));
		const limit = Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 5;
		const loaded = await loadDailyRows(family, months);
		if (loaded.failed.length === months.length) return { error: `Daily family data could not be loaded for ${loaded.failed.join(", ")}.` };
		const spendByDay = /* @__PURE__ */ new Map();
		for (const row of loaded.rows) {
			if (!DATE_ONLY.test(row.day)) continue;
			if (categoryId && row.category_id !== categoryId) continue;
			if (member && row.user_id.toLowerCase() !== member.userId.toLowerCase()) continue;
			spendByDay.set(row.day, (spendByDay.get(row.day) || 0) + row.total);
		}
		const sorted = [...spendByDay.entries()].filter(([, total]) => total !== 0).map(([day]) => dayNumber(day)).sort((a, b) => a - b);
		if (!sorted.length) return withSource(family, {
			from: months[0],
			to: months[months.length - 1],
			transactionDays: 0,
			note: "No shared-category spend days in this window.",
			...truncatedWindow && { windowNote: `Daily data is limited to ${MAX_DAILY_MONTHS} months; used ${months[0]}…${months[months.length - 1]}.` },
			...loaded.failed.length && { loadNote: `Could not load ${loaded.failed.join(", ")}; those months are missing.` }
		});
		const gaps = [];
		for (let i = 1; i < sorted.length; i++) {
			const empty = sorted[i] - sorted[i - 1] - 1;
			if (empty > 0) gaps.push({
				start: dateOfDayNumber(sorted[i - 1]),
				end: dateOfDayNumber(sorted[i]),
				days: empty,
				ongoing: false
			});
		}
		const last = sorted[sorted.length - 1];
		const endDate = today;
		const currentEmptyDays = Math.max(0, dayNumber(endDate) - last - 1);
		if (currentEmptyDays > 0) gaps.push({
			start: dateOfDayNumber(last),
			end: null,
			days: currentEmptyDays,
			ongoing: true
		});
		const ranked = gaps.sort((a, b) => b.days - a.days).slice(0, limit);
		const longest = ranked[0];
		return withSource(family, {
			from: months[0],
			to: months[months.length - 1],
			category: categoryId ? categoryName$1(categoryId) : null,
			member: member?.label || null,
			windowStart: dateOfDayNumber(sorted[0]),
			windowEnd: endDate,
			transactionDays: sorted.length,
			longestEmptyDays: longest?.days ?? 0,
			longestFrom: longest?.start ?? null,
			longestTo: longest?.end ?? null,
			currentEmptyDays,
			lastTransactionDate: dateOfDayNumber(last),
			columns: "lastSpendBefore|firstSpendAfter|emptyDays|ongoing",
			rows: ranked.map((g) => `${g.start}|${g.end ?? ""}|${g.days}|${g.ongoing ? "yes" : "no"}`).join("\n"),
			note: "emptyDays counts full calendar days with no shared-category household spend between two spend days. Days before the first spend day in the window are not counted.",
			...truncatedWindow && { windowNote: `Daily data is limited to ${MAX_DAILY_MONTHS} months; used ${months[0]}…${months[months.length - 1]}.` },
			...loaded.failed.length && { loadNote: `Could not load ${loaded.failed.join(", ")}; those months are missing.` }
		});
	};
	familyToolDeclarations = [
		{
			name: "query_member_transactions",
			description: "Expenses entered by a household member, with period, category and amount filters. member=me returns the user's own single transactions (whole history by default, so limit=10 gives the last 10). Another member returns their totals per day and shared category, never single purchases or descriptions. Omit member to compare what each one spent, e.g. on one category. Default period for others: last 3 months, max 24.",
			parameters: {
				type: "object",
				properties: {
					member: {
						type: "string",
						description: "Member name, or \"me\". Omit for everyone."
					},
					from: {
						type: "string",
						description: "Start YYYY-MM-DD or YYYY-MM."
					},
					to: {
						type: "string",
						description: "End YYYY-MM-DD or YYYY-MM."
					},
					category: {
						type: "string",
						description: "Category id or name. Must be a shared category unless member=me."
					},
					minAmount: { type: "number" },
					maxAmount: { type: "number" },
					limit: {
						type: "integer",
						description: "Max rows, default 50, max 200."
					}
				}
			}
		},
		{
			name: "get_family_member_details",
			description: "Financial profile of one household member: spend per shared category and month, shared income, and their share of the household. Aggregates only. Omit month/from/to for all time. For one category use get_family_member_contribution; for daily entries use get_family_daily_spend with groupBy=entry.",
			parameters: {
				type: "object",
				properties: {
					member: {
						type: "string",
						description: "Member name, or \"me\"."
					},
					month: {
						type: "string",
						description: "YYYY-MM."
					},
					from: {
						type: "string",
						description: "Start month YYYY-MM."
					},
					to: {
						type: "string",
						description: "End month YYYY-MM."
					}
				},
				required: ["member"]
			}
		},
		{
			name: "get_family_overview",
			description: "Family / household budget overview: household name, your role, members, shared category names, number of family goals and pending invites, and this month's combined shared spend. Prefer for \"what is our family budget\" questions.",
			parameters: {
				type: "object",
				properties: {}
			}
		},
		{
			name: "get_family_shared_totals",
			description: "Combined family spend on shared categories only (aggregates). When the user asks about Food, Utilities or any shared category (spend, trend or chart), use this for the family/shared variant AND also a personal aggregate for the personal variant — two labeled answers, not one mixed total. Omit month/from/to for ALL-TIME (full history in the household aggregates). Or pass month (YYYY-MM), or from/to months, and optional category ids. Returns the total, number of months and the monthly average. groupBy: member (who contributed most — prefer for ranking), category (default for one month), month, or omit for month x category over a range. Prefer this for family totals, averages, all-time contribution ranking and trends.",
			parameters: {
				type: "object",
				properties: {
					month: {
						type: "string",
						description: "YYYY-MM. Omit together with from/to for all-time."
					},
					from: {
						type: "string",
						description: "Start month YYYY-MM (range)."
					},
					to: {
						type: "string",
						description: "End month YYYY-MM (range)."
					},
					categories: {
						type: "array",
						items: { type: "string" },
						description: "Optional shared category ids."
					},
					groupBy: {
						type: "string",
						enum: [
							"category",
							"month",
							"member"
						],
						description: "How to group the rows. Use member for \"who contributed most\"."
					}
				}
			}
		},
		{
			name: "get_family_member_contribution",
			description: "Per-member contribution to a shared category (aggregates only — no transaction details). Use with get_family_shared_totals when the user asks who paid / who contributed for a shared category. Requires category id or name. Optional month YYYY-MM (omit for all time).",
			parameters: {
				type: "object",
				properties: {
					category: {
						type: "string",
						description: "Shared category id or name."
					},
					month: {
						type: "string",
						description: "YYYY-MM. Omit for all-time."
					}
				},
				required: ["category"]
			}
		},
		{
			name: "get_family_goals",
			description: "Family goals: the household monthly limit per shared category versus the combined spend, with remaining amount, percent used and status (ok, ahead, over). Use for \"did we go over the family limit\", \"how much can we still spend on X as a family\". Not the personal budget (use get_budget_status for that).",
			parameters: {
				type: "object",
				properties: { month: {
					type: "string",
					description: "YYYY-MM. Default current month."
				} }
			}
		},
		{
			name: "get_family_income",
			description: "Combined household income (shared income aggregates) by category, plus each member's amount and share of it. Optional month or from/to months, default current month. Use for \"who contributes more income\" or \"my share of the family income\".",
			parameters: {
				type: "object",
				properties: {
					month: {
						type: "string",
						description: "YYYY-MM. Default current month."
					},
					from: {
						type: "string",
						description: "Start month YYYY-MM (range)."
					},
					to: {
						type: "string",
						description: "End month YYYY-MM (range)."
					}
				}
			}
		},
		{
			name: "get_family_daily_spend",
			description: "Shared-category spend per day (aggregates, no transaction details) for ANY month, e.g. \"the busiest family day in August\". Optional month (YYYY-MM, default current) or from/to months (max 24), day (YYYY-MM-DD), member (name or \"me\"), category, and groupBy day (default), member, category, or entry (one row per day, member and category: who entered what). Also returns the busiest day. Use for \"what did my partner spend yesterday\" or \"which day did we spend most\".",
			parameters: {
				type: "object",
				properties: {
					month: {
						type: "string",
						description: "YYYY-MM. Default current month."
					},
					from: {
						type: "string",
						description: "Start month YYYY-MM (range)."
					},
					to: {
						type: "string",
						description: "End month YYYY-MM (range)."
					},
					day: {
						type: "string",
						description: "YYYY-MM-DD."
					},
					member: {
						type: "string",
						description: "Member name, or \"me\"."
					},
					category: {
						type: "string",
						description: "Shared category id or name."
					},
					groupBy: {
						type: "string",
						enum: [
							"day",
							"member",
							"category",
							"entry"
						]
					}
				}
			}
		},
		{
			name: "get_family_activity",
			description: "Recent household events (members joined or left, role changes, shared categories or goals changed, ownership transfer) and pending invites. Use for \"who changed the limit\" or \"who is invited\".",
			parameters: {
				type: "object",
				properties: { limit: {
					type: "integer",
					description: "Max events, default 20, max 50."
				} }
			}
		},
		{
			name: "find_family_spending_gaps",
			description: "Longest stretches with no household spend on shared (common) categories, from daily aggregates: longest empty gap in days, the current gap since the last shared spend day, and the top gaps. Prefer for \"longest period without registrations on shared categories\", \"how many days in a row with nothing on the family budget\". Omit month/from/to for the full available history (capped at 24 months of daily data). Optional category or member filter. Exact; do not estimate from monthly totals.",
			parameters: {
				type: "object",
				properties: {
					month: {
						type: "string",
						description: "YYYY-MM. Omit with from/to for all available history."
					},
					from: {
						type: "string",
						description: "Start month YYYY-MM."
					},
					to: {
						type: "string",
						description: "End month YYYY-MM."
					},
					category: {
						type: "string",
						description: "Optional shared category id or name."
					},
					member: {
						type: "string",
						description: "Optional member name, or \"me\"."
					},
					limit: {
						type: "integer",
						description: "Top gaps to list, default 5, max 20."
					}
				}
			}
		}
	];
	familyToolExecutors = {
		query_member_transactions: queryMemberTransactions,
		get_family_member_details: getFamilyMemberDetails,
		get_family_overview: getFamilyOverview,
		get_family_shared_totals: getFamilySharedTotals,
		get_family_member_contribution: getFamilyMemberContribution,
		get_family_goals: getFamilyGoals,
		get_family_income: getFamilyIncome,
		get_family_daily_spend: getFamilyDailySpend,
		get_family_activity: getFamilyActivity,
		find_family_spending_gaps: findFamilySpendingGaps
	};
	FAMILY_TOOL_LABELS = {
		query_member_transactions: "Looking up member spending",
		get_family_member_details: "Reading the member profile",
		get_family_overview: "Checking family budget",
		get_family_shared_totals: "Calculating family shared totals",
		get_family_member_contribution: "Checking member contributions",
		get_family_goals: "Checking family goals",
		get_family_income: "Checking family income",
		get_family_daily_spend: "Checking daily family spend",
		get_family_activity: "Reading family activity",
		find_family_spending_gaps: "Finding family gaps without shared spend"
	};
}));
// src/data/providers/supabase/mappers.ts
var asText, transactionFromRow, LOAN_SHORT_TO_COL, loanFromRow, paymentFromRow;
var init_mappers = __esmMin((() => {
	init_model$1();
	asText = (value) => value === void 0 || value === null ? "" : String(value);
	transactionFromRow = (row) => {
		const dt = asText(row.date);
		const loc = parseLocation(row.location ?? row.loc);
		return {
			id: String(row.id),
			type: asText(row.type || "transaction"),
			sum: asText(row.amount),
			dt,
			dsc: asText(row.description),
			cat: row.category != null ? asText(row.category) : void 0,
			cr: row.created_at ? new Date(row.created_at).getTime() : dt ? new Date(dt).getTime() : Date.now(),
			...loc ? { loc } : {},
			...row.updated_at ? { upd: String(row.updated_at) } : {},
			...row.encrypted_payload ? { encrypted_payload: row.encrypted_payload } : {}
		};
	};
	LOAN_SHORT_TO_COL = {
		title: "title",
		fp: "fp",
		sdt: "sdt",
		edt: "edt",
		fr: "fr",
		fpm: "fpm",
		fif: "fif",
		pdt: "pdt",
		frpd: "frpd",
		fls: "fls"
	};
	loanFromRow = (row) => {
		const loan = { id: String(row.id) };
		for (const key of Object.keys(LOAN_SHORT_TO_COL)) if (row[key] != null && row[key] !== "") loan[key] = row[key];
		if (row.encrypted_payload) loan.encrypted_payload = row.encrypted_payload;
		if (row.created_at) loan.cr = new Date(row.created_at).getTime();
		return loan;
	};
	paymentFromRow = (row) => {
		const payment = {
			id: String(row.id),
			loan_id: row.loan_id ? String(row.loan_id) : void 0,
			title: row.title,
			fdt: row.fdt,
			fr: row.fr,
			fpi: row.fpi,
			fpsf: row.fpsf,
			fnra: row.fnra,
			fnp: row.fnp,
			fpm: row.fpm,
			fisp: row.fisp,
			fiep: row.fiep
		};
		if (row.encrypted_payload) payment.encrypted_payload = row.encrypted_payload;
		if (row.created_at) payment.cr = new Date(row.created_at).getTime();
		return payment;
	};
}));
// src/shared/utils/constants.ts
var categories, monthNames, getSuggestions, incomeSuggestions;
var init_constants = __esmMin((() => {
	categories = [
		{
			value: "",
			label: "Category"
		},
		{
			value: "2",
			label: "Entertainment"
		},
		{
			value: "3",
			label: "Food"
		},
		{
			value: "4",
			label: "Gifts"
		},
		{
			value: "5",
			label: "Household Items/Supplies"
		},
		{
			value: "6",
			label: "Housing"
		},
		{
			value: "7",
			label: "Medical / Healthcare"
		},
		{
			value: "9",
			label: "Transportation"
		},
		{
			value: "10",
			label: "Utilities"
		},
		{
			value: "1",
			label: "Clothing"
		},
		{
			value: "12",
			label: "Family"
		},
		{
			value: "8",
			label: "Personal"
		},
		{
			value: "11",
			label: "Travel"
		},
		{
			value: "13",
			label: "Investment"
		}
	];
	monthNames = [
		"January",
		"February",
		"March",
		"April",
		"May",
		"June",
		"July",
		"August",
		"September",
		"October",
		"November",
		"December"
	];
	getSuggestions = () => {
		return {
			"": [],
			1: [
				"haine",
				"incaltaminte",
				"pantaloni",
				"tricouri",
				"Nelea",
				"Leo",
				"Sergiu"
			],
			2: [
				"happy hour",
				"benzinarie",
				"ceai/cafea",
				"restaurant",
				"ingetata",
				"parc",
				"alcool"
			],
			3: [
				"market",
				"apa",
				"lunch",
				"inghetata",
				"straus/glovo food"
			],
			4: [
				"flori",
				"Nelea",
				"Sergiu",
				"zi de nastere"
			],
			5: [
				"igiena/curatinie",
				"scutece",
				"Leo"
			],
			6: [
				"house",
				"rata la jakala/ffw",
				"rata la ipoteca",
				"rata la cred de consum",
				"apartment rent"
			],
			7: [
				"farmacie",
				"stomatolog",
				"pediatru",
				"Nelea",
				"Sergiu",
				"Leo",
				"sport",
				"asigurare"
			],
			8: [
				"haircut",
				"nails",
				"Nelea",
				"Sergiu",
				"beauty",
				"subscription"
			],
			9: [
				"benzina",
				"motorina",
				"car service",
				"lichid parbriz",
				"car wash",
				"taxi",
				"parcare",
				"troleibus"
			],
			10: [
				"gaz",
				"lumina",
				"orange",
				"bloc"
			],
			11: ["Romania", "travel funds"],
			12: [
				"Nelea",
				"Leo",
				"Sergiu",
				"gradinita",
				"jucarii",
				"teren de joaca"
			],
			13: [],
			14: [
				"vin",
				"bere",
				"whiskey",
				"cognac",
				"gin",
				"cocktails"
			]
		};
	};
	incomeSuggestions = [
		"salary",
		"bonus",
		"freelance",
		"overtime",
		"interest",
		"gift",
		"cashback",
		"sale",
		"family",
		"wedding",
		"godparent",
		"up-dejun"
	];
}));
// src/ai/context/summary.ts
init_constants();
init_utils();
init_config();
init_data();
var whole$2 = (value) => Math.round(value);
var topCounts = (entries, limit) => [...entries.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0])).slice(0, limit).map(([key, { count, total }]) => `${key}|${count}|${whole$2(total)}`);
/**
* Compact, deterministic overview of the whole history (~2–4k tokens for five
* years). It is the stable prefix of every chat request, so identical output
* for identical data keeps Gemini's implicit prompt cache effective.
*/
var buildDataSummary = (items, currency, shareDescriptions) => {
	const months = /* @__PURE__ */ new Map();
	const years = /* @__PURE__ */ new Map();
	const recentDescriptions = /* @__PURE__ */ new Map();
	const recentTags = /* @__PURE__ */ new Map();
	const today = localToday();
	const yearAgo = `${parseInt(today.slice(0, 4)) - 1}${today.slice(4)}`;
	let expenseCount = 0;
	let incomeCount = 0;
	for (const item of items) {
		const month = months.get(item.month) || {
			spent: 0,
			income: 0,
			cats: /* @__PURE__ */ new Map()
		};
		const year = years.get(item.date.slice(0, 4)) || {
			spent: 0,
			income: 0
		};
		if (item.kind === "income") {
			incomeCount++;
			month.income += item.amount;
			year.income += item.amount;
		} else {
			expenseCount++;
			month.spent += item.amount;
			year.spent += item.amount;
			month.cats.set(item.cat, (month.cats.get(item.cat) || 0) + item.amount);
			if (item.date > yearAgo) {
				if (shareDescriptions && item.search) {
					const key = item.search.replace(/\s*#.*$/, "").trim() || item.search;
					const entry = recentDescriptions.get(key) || {
						count: 0,
						total: 0
					};
					recentDescriptions.set(key, {
						count: entry.count + 1,
						total: entry.total + item.amount
					});
				}
				for (const tag of extractHashtags(item.desc)) {
					const key = `#${normalizeText(tag)}`;
					const entry = recentTags.get(key) || {
						count: 0,
						total: 0
					};
					recentTags.set(key, {
						count: entry.count + 1,
						total: entry.total + item.amount
					});
				}
			}
		}
		months.set(item.month, month);
		years.set(item.date.slice(0, 4), year);
	}
	const firstDate = items.length ? items[items.length - 1].date : "-";
	const lines = [
		`TODAY ${today} | CURRENCY ${currency} | summary amounts rounded to whole units`,
		`CATEGORIES ${categories.filter((c) => c.value).map((c) => `${c.value}=${c.label}`).join(" ")}`,
		`HISTORY since ${firstDate} | ${expenseCount} expenses | ${incomeCount} incomes`,
		"",
		"YEARS year|spent|income|saved",
		...[...years.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([y, v]) => `${y}|${whole$2(v.spent)}|${whole$2(v.income)}|${whole$2(v.income - v.spent)}`),
		"",
		"MONTHS month|spent|income|spent per category id:amount",
		...[...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([m, v]) => {
			const cats = [...v.cats.entries()].sort((a, b) => b[1] - a[1]).map(([id, total]) => `${id || "?"}:${whole$2(total)}`).join(" ");
			return `${m}|${whole$2(v.spent)}|${whole$2(v.income)}|${cats}`;
		})
	];
	if (recentDescriptions.size) lines.push("", "TOP EXPENSE DESCRIPTIONS LAST 12 MONTHS description|count|total", ...topCounts(recentDescriptions, AI_LIMITS.summaryTopDescriptions));
	if (recentTags.size) lines.push("", "TOP HASHTAGS LAST 12 MONTHS tag|count|total", ...topCounts(recentTags, 15));
	return lines.join("\n");
};
// src/features/loans/utils/loanEngine.ts
/**
* Pure loan calculation engine for banking-grade financial software
*
* ARCHITECTURAL PRINCIPLES:
*
* 1. SEPARATION OF CALCULATION AND PRESENTATION
*    - All calculation functions return raw floating-point values (unrounded)
*    - Rounding is deferred to the presentation/display layer only
*    - This prevents cumulative rounding errors that can cause financial discrepancies
*
* 2. PRECISION PRESERVATION (Banking Standard)
*    - Financial calculations maintain full IEEE 754 double precision (64-bit)
*    - Intermediate calculations never round values
*    - Only final display values are rounded to 2 decimal places
*
* 3. WHY ROUNDING IS DELAYED:
*
*    a) CUMULATIVE ERROR PREVENTION:
*       Rounding errors compound over multiple calculations. For example:
*       - Payment 1: 1,234.567 → rounded to 1,234.57 (error: -0.003)
*       - Payment 2: 1,234.567 → rounded to 1,234.57 (error: -0.003)
*       - After 360 payments: cumulative error = -1.08 (significant!)
*
*    b) REGULATORY COMPLIANCE:
*       Banking regulations (Basel III, IFRS) require calculations to maintain
*       precision until final presentation. Rounding intermediate values violates
*       these standards and can lead to audit findings.
*
*    c) BALANCE RECONCILIATION:
*       Loan balances must reconcile to the penny. Rounding intermediate values
*       can cause final balance discrepancies that require manual adjustments,
*       which are not acceptable in automated banking systems.
*
*    d) INTEREST ACCURACY:
*       Interest calculations depend on exact principal balances. Rounding
*       principal prematurely causes interest calculation errors that compound
*       over the loan term, potentially violating usury laws.
*
*    e) CROSS-SYSTEM CONSISTENCY:
*       Banking systems must produce identical results across platforms.
*       Rounding at calculation time introduces platform-dependent variations.
*       Rounding only at display ensures consistent core calculations.
*
* 4. FRAMEWORK AGNOSTIC:
*    - No dependencies on React, Angular, Vue, or other UI frameworks
*    - Can be used in Node.js, browser, or server-side environments
*    - Fully testable without framework setup
*
* 5. PURE FUNCTIONS:
*    - All functions are pure (no side effects)
*    - Same inputs always produce same outputs
*    - No global state or external dependencies
*    - Thread-safe and parallelizable
*/
/**
* Split date string (DD.MM.YYYY) into components
*/
var splitDate$1 = (date) => {
	const splitted = date.split(".");
	return [
		splitted[0],
		splitted[1],
		splitted[2]
	];
};
/**
* Calculate number of months between two dates
*/
var getNumberOfMonths = (firstDate, secondDate) => {
	const [day1, month1, year1] = splitDate$1(firstDate);
	const [day2, month2, year2] = splitDate$1(secondDate);
	const date1 = new Date(Number(year1), Number(month1) - 1, Number(day1));
	const date2 = new Date(Number(year2), Number(month2) - 1, Number(day2));
	return (date2.getFullYear() - date1.getFullYear()) * 12 + (date2.getMonth() - date1.getMonth());
};
/**
* Calculate number of payment periods between two dates.
*
* Banking convention used here:
* - We count payments by month, but the end day matters.
* - If `endDay` is before `startDay` (e.g. 22.05 → 20.05), the last month does not
*   represent a full additional payment period, so we do NOT add the extra +1 period.
* - If `endDay` is on/after `startDay`, we include the last period.
*
* Examples:
* - 22.05.2026 → 20.05.2046: monthsDiff=240, endDay<startDay ⇒ periods=240
* - 20.05.2026 → 20.05.2046: monthsDiff=240, endDay>=startDay ⇒ periods=241
*/
var getNumberOfPaymentPeriods = (startDate, endDate) => {
	const [day1] = splitDate$1(startDate);
	const [day2] = splitDate$1(endDate);
	const startDay = Number(day1);
	const endDay = Number(day2);
	const monthsDiff = getNumberOfMonths(startDate, endDate);
	return Math.max(1, monthsDiff + (endDay >= startDay ? 1 : 0));
};
/**
* Calculate annuity payment using the standard present value of annuity formula
*
* MATHEMATICAL FOUNDATION:
* This function implements the standard annuity formula used in banking and finance:
*
*   A = P × r / (1 - (1 + r)^(-n))
*
* Where:
*   A = Monthly annuity payment (what we're calculating)
*   P = Present value (remaining principal balance)
*   r = Periodic interest rate (monthly rate = annualRate / 12 / 100)
*   n = Number of payment periods (remaining months)
*
* DERIVATION:
* The formula is derived from the present value of an ordinary annuity:
*   PV = A × [(1 - (1 + r)^(-n)) / r]
*
* Solving for A (annuity payment):
*   A = PV × r / (1 - (1 + r)^(-n))
*
* This ensures that the present value of all future payments equals the remaining principal,
* maintaining the loan's amortization schedule.
*
* PRECISION CONSIDERATIONS:
* - Returns unrounded value to maintain full floating-point precision
* - Rounding is deferred to the presentation layer to prevent cumulative rounding errors
* - Banking regulations require calculations to maintain precision until final display
*
* @param principal - Remaining principal balance (must be positive)
* @param annualRate - Annual interest rate as percentage (e.g., 5.5 for 5.5% APR)
* @param startDate - Start date for calculation period (DD.MM.YYYY format)
* @param endDate - End date for calculation period (DD.MM.YYYY format)
* @returns Monthly annuity payment in raw floating-point format (unrounded for precision)
*
* @throws Error if principal <= 0 or rate < 0 (invalid financial parameters)
*/
var calculateAnnuity = (principal, annualRate, startDate, endDate) => {
	if (principal <= 0) throw new Error("calculateAnnuity: principal must be positive");
	if (annualRate < 0) throw new Error("calculateAnnuity: rate must be non-negative");
	const n = getNumberOfPaymentPeriods(startDate, endDate);
	if (n <= 0) return principal;
	const r = annualRate / 12 / 100;
	if (r === 0 || annualRate === 0) return principal / n;
	const onePlusR = 1 + r;
	const denominator = 1 - Math.pow(onePlusR, -n);
	if (Math.abs(denominator) < 1e-10) return principal / n;
	return principal * r / denominator;
};
/**
* Calculate fixed monthly principal reduction (Linear/Equal Principal method)
*
* MATHEMATICAL FOUNDATION:
* In a decreasing installment loan (equal principal method), the principal
* is paid down in equal chunks over the life of the loan.
*
*   PrincipalPayment = TotalPrincipal / TotalMonths
*
* @param principal - Remaining principal balance
* @param startDate - Start date for calculation period
* @param endDate - End date for calculation period
* @returns Monthly principal payment
*/
var calculateLinearPrincipal = (principal, startDate, endDate) => {
	if (principal <= 0) throw new Error("calculateLinearPrincipal: principal must be positive");
	const n = getNumberOfPaymentPeriods(startDate, endDate);
	if (n <= 0) return principal;
	return principal / n;
};
/**
* Recalculate annuity payment after interest rate change
*
* BANKING REGULATION COMPLIANCE:
* When an interest rate changes during the loan term, the new payment must be recalculated
* following strict financial accounting principles to ensure accurate amortization.
*
* CRITICAL RECALCULATION SEQUENCE (Banking Standard):
* The order of operations is MANDATORY and follows international banking standards:
*
* Step 1: Apply final payment with OLD interest rate
*   - Calculate interest accrued using the OLD rate for the period ending on rate change date
*   - Apply the existing payment (calculated with old rate) to cover interest + principal
*   - This ensures all interest accrued under the old rate is properly paid
*
* Step 2: Update remaining principal balance
*   - Subtract principal reduction from current balance
*   - This becomes the new principal for recalculation
*   - Principal = CurrentPrincipal - (Payment - InterestAtOldRate)
*
* Step 3: Calculate remaining loan term
*   - Determine months between rate change date and original loan maturity date
*   - This is the new amortization period for the recalculated payment
*   - Formula: remainingMonths = monthsBetween(rateChangeDate, loanEndDate)
*
* Step 4: Recalculate annuity with NEW interest rate
*   - Use updated principal and remaining months
*   - Apply NEW interest rate to calculate new monthly payment
*   - Formula: newPayment = calculateAnnuity(updatedPrincipal, newRate, rateChangeDate, loanEndDate)
*
* WHY THIS ORDER MATTERS:
* - Applying payment first ensures interest accrued under old rate is settled
* - Recalculating from updated principal maintains loan balance accuracy
* - Using remaining months (not original term) ensures correct amortization schedule
* - This prevents principal balance discrepancies and ensures regulatory compliance
*
* FINANCIAL INVARIANTS (Must always hold):
* 1. When rate decreases → new payment must decrease (or remain equal)
* 2. When rate increases → new payment must increase (or remain equal)
* 3. Total interest paid over loan life must be accurate
* 4. Final principal balance must be within ±0.01 tolerance
*
* @param params - Recalculation parameters
* @param params.currentPrincipal - Current principal balance before payment (must be positive)
* @param params.currentPayment - Current monthly payment calculated with old rate (must be positive)
* @param params.oldRate - Old annual interest rate as percentage (e.g., 5.5 for 5.5% APR)
* @param params.newRate - New annual interest rate as percentage (e.g., 4.5 for 4.5% APR)
* @param params.rateChangeDate - Date when rate change takes effect (DD.MM.YYYY format)
* @param params.loanEndDate - Original loan maturity date (DD.MM.YYYY format)
* @param params.applyPaymentFirst - Whether to apply payment with old rate first (default: true)
*                                   Set to false if payment was already applied externally
* @returns Object containing:
*   - newPayment: Recalculated monthly payment using new rate (unrounded)
*   - updatedPrincipal: Principal balance after applying old rate payment (unrounded)
*   - remainingMonths: Number of months from rate change to loan maturity
*
* @throws Error if validation fails (invalid parameters, payment insufficient for interest)
*/
var recalculateAfterRateChange = (params) => {
	const { currentPrincipal, currentPayment, oldRate, newRate, rateChangeDate, loanEndDate, applyPaymentFirst = true, method = "equal_installment" } = params;
	if (currentPrincipal <= 0) throw new Error("recalculateAfterRateChange: currentPrincipal must be positive");
	if (currentPayment <= 0) throw new Error("recalculateAfterRateChange: currentPayment must be positive");
	if (oldRate < 0 || newRate < 0) throw new Error("recalculateAfterRateChange: rates must be non-negative");
	const remainingMonths = getNumberOfPaymentPeriods(rateChangeDate, loanEndDate);
	if (remainingMonths <= 0) return {
		newPayment: currentPrincipal,
		updatedPrincipal: currentPrincipal,
		remainingMonths: 0
	};
	let updatedPrincipal = currentPrincipal;
	if (applyPaymentFirst) {
		const interestAmount = currentPrincipal * (oldRate / 12 / 100);
		const principalReduction = currentPayment - interestAmount;
		if (principalReduction < 0) throw new Error(`recalculateAfterRateChange: Payment ${currentPayment} is too small to cover interest ${interestAmount} with old rate ${oldRate}%`);
		updatedPrincipal = currentPrincipal - principalReduction;
		if (updatedPrincipal < 0) updatedPrincipal = 0;
	}
	return {
		newPayment: method === "equal_installment" ? calculateAnnuity(updatedPrincipal, newRate, rateChangeDate, loanEndDate) : calculateLinearPrincipal(updatedPrincipal, rateChangeDate, loanEndDate),
		updatedPrincipal,
		remainingMonths
	};
};
/**
* Calculate interest accrued for a specific time period
*
* BANKING INTEREST CALCULATION FORMULA:
* This function implements the standard simple interest formula used in banking:
*
*   Interest = Principal × (AnnualRate / 100) × (DaysInPeriod / DaysInYear)
*
* MATHEMATICAL BREAKDOWN:
*
* 1. Principal × (AnnualRate / 100):
*    - Converts annual percentage rate to decimal form
*    - Example: 5.5% → 0.055
*    - This represents the interest rate as a decimal multiplier
*
* 2. × (DaysInPeriod / DaysInYear):
*    - Calculates the time factor as a fraction of the year
*    - Accounts for actual days in the period (not all months have 30 days)
*    - Example: 30 days / 360 days = 0.08333... (1/12 of a year)
*
* 3. Combined Formula:
*    - Interest = P × r × (d / D)
*    - Where: P = Principal, r = AnnualRate/100, d = DaysInPeriod, D = DaysInYear
*
* DAY COUNT CONVENTIONS (Banking Standards):
*
* ACT/360 (Actual/360):
*   - Uses actual number of days in period
*   - Uses 360 days as the year denominator
*   - Common in European banking and money markets
*   - Example: 30-day period in February (28 days) = 28/360
*   - Formula: Interest = Principal × Rate × (ActualDays / 360)
*
* ACT/365 (Actual/365):
*   - Uses actual number of days in period
*   - Uses 365 days as the year denominator (366 for leap years)
*   - Common in UK banking and some international markets
*   - Example: 30-day period = 30/365
*   - Formula: Interest = Principal × Rate × (ActualDays / 365)
*
* WHY ACTUAL DAYS MATTER:
* - Not all months have 30 days (February has 28/29)
* - Interest accrues daily, so actual days must be used
* - Using 30-day months causes inaccuracies over time
* - Banking regulations require actual day counting for accuracy
*
* PRECISION:
* - Returns unrounded value to maintain calculation precision
* - Rounding is deferred to presentation layer
* - Critical for accurate interest accrual over loan term
*
* @param principal - Principal balance at start of period (must be positive)
* @param annualRate - Annual interest rate as percentage (e.g., 5.5 for 5.5% APR)
* @param daysInPeriod - Actual number of days in the interest period (must be non-negative)
* @param dayCountMethod - Day count convention: 'act/360' (European) or 'act/365' (UK/International)
* @returns Interest amount accrued for the period in raw floating-point format (unrounded)
*
* @throws Error if principal <= 0, rate < 0, or daysInPeriod < 0
*
* Example:
*   Principal: 100,000 RON
*   Annual Rate: 5%
*   Days: 30
*   Method: act/360
*   Interest = 100,000 × (5/100) × (30/360) = 416.666... RON
*/
var calculatePeriodInterest = (principal, annualRate, daysInPeriod, dayCountMethod = "act/360") => {
	if (principal <= 0) throw new Error("calculatePeriodInterest: principal must be positive");
	if (annualRate < 0) throw new Error("calculatePeriodInterest: rate must be non-negative");
	if (daysInPeriod < 0) throw new Error("calculatePeriodInterest: daysInPeriod must be non-negative");
	const daysInYear = dayCountMethod === "act/360" ? 360 : 365;
	return principal * (annualRate / 100) * (daysInPeriod / daysInYear);
};
// src/features/loans/utils/paymentClassification.ts
/** Title keywords that mark an advance/extra payment (not the regular installment). */
var EARLY_PAYMENT_TITLE_KEYS = [
	"anticipat",
	"avans",
	"înainte",
	"inainte",
	"prematur",
	"extra",
	"suplimentar",
	"early",
	"advance",
	"premature",
	"additional"
];
function isEarlyPaymentByTitle(title) {
	const normalized = (title ?? "").toLowerCase();
	return EARLY_PAYMENT_TITLE_KEYS.some((key) => normalized.includes(key));
}
function isSmallInstallment(amount, recurringAmount) {
	return recurringAmount > 0 && amount > 0 && amount < recurringAmount * .5;
}
// src/features/loans/utils/paydown-node.ts
var zeroFill = (i) => (i < 10 ? "0" : "") + i;
var zeroFillDate = (date) => {
	if (typeof date !== "string") throw new Error("zeroFillDate illegal parameter type");
	if (!date) return "N/A";
	const [day, month, year] = splitDate(date);
	return `${zeroFill(Number(day))}.${zeroFill(Number(month))}.${year}`;
};
var splitDate = (date) => {
	const splitted = date.split(".");
	return [
		splitted[0],
		splitted[1],
		splitted[2]
	];
};
var dateToInteger = (date) => {
	const [day, month, year] = splitDate(date);
	return Number(year + zeroFill(Number(month)) + zeroFill(Number(day)));
};
var isLeapYear = (year) => {
	return year % 4 === 0 && year % 100 !== 0 || year % 400 === 0;
};
var daysInMonth$1 = (month, year) => {
	if ([
		1,
		3,
		5,
		7,
		8,
		10,
		12
	].includes(month)) return 31;
	else if ([
		4,
		6,
		9,
		11
	].includes(month)) return 30;
	else if (month === 2) return isLeapYear(year) ? 29 : 28;
	else throw new Error("daysInMonth: invalid month");
};
var calculateDayCount = (firstDate, secondDate, excludeLastDay = false) => {
	const lastDay = excludeLastDay ? 0 : 1;
	const [day1, month1, year1] = splitDate(firstDate);
	const [day2, month2, year2] = splitDate(secondDate);
	const date1 = new Date(Number(year1), Number(month1) - 1, Number(day1));
	const date2 = new Date(Number(year2), Number(month2) - 1, Number(day2));
	return Math.round((date2.getTime() - date1.getTime()) / 864e5) + lastDay;
};
var checkDateValidity = (date) => {
	const result = date.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
	if (!result) return false;
	const day = Number(result[1]);
	const month = Number(result[2]);
	const year = Number(result[3]);
	if (month < 1 || month > 12) return false;
	const lastDayOfMonth = daysInMonth$1(month, year);
	return day >= 1 && day <= lastDayOfMonth;
};
var isNumeric = (n) => {
	return !isNaN(parseFloat(n)) && isFinite(n);
};
var numberIsValid = (n) => {
	return !isNaN(n) && typeof n === "number" && n >= 0;
};
/**
* Format financial value to 2 decimal places for UI/output display
*
* BANKING DISPLAY STANDARD:
* This function implements standard banking rounding to 2 decimal places
* (cents/bani) for final presentation only.
*
* CRITICAL RESTRICTION:
* This function MUST ONLY be used at the output/presentation layer.
* It MUST NEVER be used in core financial calculations.
*
* ROUNDING METHOD:
* Uses standard "round half up" method:
*   - Multiply by 100 to shift decimal point
*   - Round to nearest integer
*   - Divide by 100 to restore decimal point
*
* Examples:
*   1234.567 → 1234.57 (rounds up)
*   1234.564 → 1234.56 (rounds down)
*   1234.565 → 1234.57 (rounds up - half up)
*
* WHY NOT USED IN CALCULATIONS:
* - Rounding intermediate values causes cumulative errors
* - Violates banking precision requirements
* - Can cause balance reconciliation failures
* - See detailed explanation in FORMATTING LAYER comment above
*
* @param input - Raw floating-point value from calculation engine
* @returns Value rounded to 2 decimal places for display
*/
var funcRound = (input) => {
	return Math.round(input * 100) / 100;
};
var hasExplicitInstallment = (e) => e.pay_installment != null && typeof e.pay_installment === "number" && !isNaN(e.pay_installment) && e.pay_installment > 0;
var isAutoRecurringOnly = (e) => Boolean(e.pay_recurring) && !hasExplicitInstallment(e) && !e.ending && !e.hasOwnProperty("new_principal");
var canMergeEvents = (a, b) => {
	if (a.ending || b.ending) return false;
	const aInst = hasExplicitInstallment(a);
	const bInst = hasExplicitInstallment(b);
	if (aInst && bInst) return false;
	if (isAutoRecurringOnly(a) && bInst) return true;
	if (aInst && isAutoRecurringOnly(b)) return true;
	if (isAutoRecurringOnly(a) && isAutoRecurringOnly(b)) return true;
	const aRate = a.hasOwnProperty("rate");
	const bRate = b.hasOwnProperty("rate");
	const aFee = a.hasOwnProperty("pay_single_fee");
	const bFee = b.hasOwnProperty("pay_single_fee");
	const aNewPrin = a.hasOwnProperty("new_principal");
	const bNewPrin = b.hasOwnProperty("new_principal");
	if (aRate && bInst || bRate && aInst) return true;
	if (aFee && bInst || bFee && aInst) return true;
	if (aNewPrin && bRate || bNewPrin && aRate) return true;
	if (aNewPrin && bInst || bNewPrin && aInst) return true;
	if (aRate && isAutoRecurringOnly(b) || bRate && isAutoRecurringOnly(a)) return true;
	if (aRate && bRate && !aInst && !bInst) return true;
	return false;
};
var getMonthYearKey = (date) => {
	const [, month, year] = date.split(".");
	return `${month}.${year}`;
};
var isUserInstallmentEvent = (e) => hasExplicitInstallment(e) && !e.isSimulatedPayment;
var shouldSkipAutoRecurring = (event, allEvents) => {
	if (!isAutoRecurringOnly(event)) return false;
	const eventDate = dateToInteger(event.date);
	const monthKey = getMonthYearKey(event.date);
	return allEvents.some((e) => {
		if (!isUserInstallmentEvent(e)) return false;
		if (getMonthYearKey(e.date) !== monthKey) return false;
		return dateToInteger(e.date) >= eventDate;
	});
};
var eventArraySorter = (a, b) => {
	const dateA = dateToInteger(a.date);
	const dateB = dateToInteger(b.date);
	if (dateA !== dateB) return dateA - dateB;
	const earlyA = a.isEarlyPayment ? 1 : 0;
	const earlyB = b.isEarlyPayment ? 1 : 0;
	if (earlyA !== earlyB) return earlyA - earlyB;
	return (a.event_order ?? 0) - (b.event_order ?? 0);
};
var Days = class {
	day;
	month;
	year;
	constructor(initDate) {
		if (initDate) this.setCurrent(initDate);
	}
	getCurrent() {
		return `${zeroFill(this.day)}.${zeroFill(this.month)}.${this.year}`;
	}
	setCurrent(current) {
		const [day, month, year] = splitDate(current);
		this.day = Number(day);
		this.month = Number(month);
		this.year = Number(year);
		return this;
	}
	getNext() {
		const date = new Date(this.year, this.month - 1, this.day);
		date.setDate(date.getDate() + 1);
		this.day = date.getDate();
		this.month = date.getMonth() + 1;
		this.year = date.getFullYear();
		return `${zeroFill(this.day)}.${zeroFill(this.month)}.${this.year}`;
	}
	getPrev() {
		const date = new Date(this.year, this.month - 1, this.day);
		date.setDate(date.getDate() - 1);
		this.day = date.getDate();
		this.month = date.getMonth() + 1;
		this.year = date.getFullYear();
		return `${zeroFill(this.day)}.${zeroFill(this.month)}.${this.year}`;
	}
	getNthMonthNthDay(periodInMonths, dayNumber) {
		if (periodInMonths === 1 && (dayNumber === 31 || this.month === 1 && dayNumber > 28)) return this.getNextMonthLastDay();
		let nextMonth = this.month + periodInMonths;
		let year = this.year;
		if (nextMonth > 12) {
			nextMonth = nextMonth - 12;
			year++;
		}
		const actualDay = dayNumber === 31 ? daysInMonth$1(nextMonth, year) : dayNumber;
		this.day = actualDay;
		this.month = nextMonth;
		this.year = year;
		return `${zeroFill(actualDay)}.${zeroFill(nextMonth)}.${year}`;
	}
	getNextMonthLastDay() {
		let nextMonth = this.month;
		let year = this.year;
		if (nextMonth === 12) {
			nextMonth = 1;
			year++;
		} else nextMonth++;
		const lastDay = daysInMonth$1(nextMonth, year);
		this.day = lastDay;
		this.month = nextMonth;
		this.year = year;
		return `${lastDay}.${zeroFill(nextMonth)}.${year}`;
	}
};
var PaydownCalculator = class {
	eventArray = [];
	sumOfInterests = 0;
	sumOfReductions = 0;
	latestCalculatedInterestDate = "";
	latestPaymentDate = "";
	currentRate = 0;
	currentRecurringPayment = null;
	currentPrincipal = 0;
	gpiSumOfInterests = 0;
	totalNumberOfDays = 0;
	gpiTotalDays = 0;
	paymentLogArray = [];
	debugLogArray = [];
	dayCountDivisor = 0;
	latestPeriodEndDate = "";
	init = {};
	roundValues = true;
	initialFee = 0;
	sumOfFees = 0;
	currentRecurringFee = 0;
	currentSingleFee = 0;
	recurringPaymentPeriod = 1;
	rateHashMap = {};
	loggedRateChangeEvents = /* @__PURE__ */ new Set();
	annualSummaries = {};
	paymentLoggingEnabled = false;
	debugLoggingEnabled = false;
	debugPrintToConsole = true;
	/** Principal for display: new_principal if refinanced, else init principal */
	effectivePrincipal = 0;
	/** Remaining principal after last actual payment (was_payed) */
	remainingPrincipalAfterPaid = 0;
	hasAnyPrincipalState = false;
	sumOfReductionsAfterPaid = 0;
	interestPaid = 0;
	parseDate = (dateStr) => {
		const [day, month, year] = dateStr.split(".").map(Number);
		return new Date(year, month - 1, day);
	};
	round = (input) => {
		if (typeof input !== "number" || isNaN(input)) throw new Error("round: illegal parameter type");
		return this.roundValues ? funcRound(input) : input;
	};
	/**
	* Accrue interest from the day after latestCalculatedInterestDate up to boundaryDate (inclusive),
	* using the CURRENT principal/rate. This is used for events like new_principal (refinance) where
	* we must account for interest up to the event date BEFORE mutating principal.
	*/
	accrueInterestUntil = (dateObj, boundaryDate) => {
		if (this.latestCalculatedInterestDate === boundaryDate) return;
		const startDate = dateObj.setCurrent(this.latestCalculatedInterestDate).getNext();
		const endDate = boundaryDate;
		const accrued = this.getPeriodInterests(this.currentPrincipal, this.currentRate, startDate, endDate);
		this.sumOfInterests += accrued;
		this.latestCalculatedInterestDate = boundaryDate;
		this.latestPeriodEndDate = boundaryDate;
	};
	getEffectivePrincipal() {
		return this.effectivePrincipal;
	}
	getRemainingPrincipalAfterPaid() {
		return this.remainingPrincipalAfterPaid;
	}
	getHasAnyPrincipalState() {
		return this.hasAnyPrincipalState;
	}
	getSumOfReductionsAfterPaid() {
		return this.sumOfReductionsAfterPaid;
	}
	getTotalNumberOfDays() {
		return this.totalNumberOfDays;
	}
	logPayment = (payment) => {
		if (payment.was_payed === true) {
			if (payment.interest !== void 0 && payment.interest !== null && payment.interest !== "-") {
				const interestValue = typeof payment.interest === "string" ? parseFloat(payment.interest) || 0 : payment.interest || 0;
				this.interestPaid += interestValue;
			}
			if (payment.reduction !== void 0 && payment.reduction !== null && payment.reduction !== "-") {
				const reductionValue = typeof payment.reduction === "string" ? parseFloat(payment.reduction) || 0 : payment.reduction || 0;
				this.sumOfReductionsAfterPaid += reductionValue;
			}
		}
		if (payment.principal !== void 0 && payment.principal !== null && payment.principal !== "-") {
			const isPrincipalResetEvent = payment.installment === "-" && payment.reduction === "-" && payment.interest === "-";
			if (payment.was_payed === true || isPrincipalResetEvent) {
				this.hasAnyPrincipalState = true;
				this.remainingPrincipalAfterPaid = typeof payment.principal === "string" ? parseFloat(payment.principal) || 0 : payment.principal || 0;
			}
		}
		if (this.paymentLoggingEnabled) {
			if (payment.date.length !== 10) payment.date = zeroFillDate(payment.date);
			this.paymentLogArray.push(payment);
		}
	};
	checkDate = (date, context = "") => {
		if (!date) throw new Error(`checkDate: ${context} date is missing`);
		if (typeof date !== "string") throw new Error(`checkDate: ${context} date must be of type string: ${date}`);
		if (!checkDateValidity(date)) throw new Error(`checkDate: ${context} date is invalid: ${date}`);
	};
	getPeriodInterests = (principal, rate, startDate, endDate) => {
		let sumOfInterests = 0;
		if (!principal) throw new Error("getPeriodInterests: invalid parameter: principal");
		if (!startDate) throw new Error("getPeriodInterests: invalid parameter: startDate");
		if (!endDate) throw new Error("getPeriodInterests: invalid parameter: endDate");
		if (dateToInteger(startDate) > dateToInteger(endDate)) throw new Error(`getPeriodInterests: invalid date: startDate ${startDate} is after endDate ${endDate}`);
		if (this.latestPeriodEndDate) {
			if (calculateDayCount(this.latestPeriodEndDate, startDate, true) !== 1) throw new Error(`Date difference is not one day as expected, latestPeriodEndDate: ${this.latestPeriodEndDate} startDate: ${startDate}`);
		}
		const totalNumberOfDays = calculateDayCount(startDate, endDate);
		this.totalNumberOfDays += totalNumberOfDays;
		if (this.debugLoggingEnabled) this.debugLogPeriodStart(startDate, totalNumberOfDays, principal, rate);
		if (this.rateHashMap.hasOwnProperty(dateToInteger(startDate))) {
			rate = this.rateHashMap[dateToInteger(startDate)];
			const startDateInt = dateToInteger(startDate);
			if (!this.loggedRateChangeEvents.has(startDateInt)) {
				this.logPayment({
					date: startDate,
					rate,
					installment: "-",
					reduction: "-",
					interest: "-",
					principal,
					fee: "-"
				});
				this.loggedRateChangeEvents.add(startDateInt);
			}
		}
		if (this.debugLoggingEnabled) this.debugLog(`Interest rate: ${rate}`);
		let rateEvent = this.getFirstEventAfterDate("rate", startDate, endDate);
		if (rateEvent) {
			let subperiodStartDate = startDate;
			let rateEventDate = rateEvent.date;
			let currentRate = rate;
			let numberOfDays, subperiodInterest;
			while (rateEvent) {
				numberOfDays = calculateDayCount(subperiodStartDate, rateEventDate, true);
				this.gpiTotalDays += numberOfDays;
				const dayCountMethod = this.dayCountDivisor === 360 ? "act/360" : "act/365";
				subperiodInterest = calculatePeriodInterest(principal, currentRate, numberOfDays, dayCountMethod);
				if (this.debugLoggingEnabled) this.debugLogSubperiod(numberOfDays, subperiodInterest, rateEvent.date, rateEvent.rate);
				sumOfInterests += subperiodInterest;
				currentRate = rateEvent.rate;
				const rateEventDateInt = dateToInteger(rateEvent.date);
				if (!this.loggedRateChangeEvents.has(rateEventDateInt)) {
					this.logPayment({
						date: rateEvent.date,
						rate: rateEvent.rate,
						installment: "-",
						reduction: "-",
						interest: "-",
						principal,
						fee: "-"
					});
					this.loggedRateChangeEvents.add(rateEventDateInt);
				}
				const nextRateEvent = this.getFirstEventAfterDate("rate", rateEventDate, endDate);
				subperiodStartDate = rateEventDate;
				if (nextRateEvent) rateEventDate = nextRateEvent.date;
				rateEvent = nextRateEvent;
			}
			numberOfDays = calculateDayCount(rateEventDate, endDate);
			this.gpiTotalDays += numberOfDays;
			const dayCountMethod = this.dayCountDivisor === 360 ? "act/360" : "act/365";
			subperiodInterest = calculatePeriodInterest(principal, currentRate, numberOfDays, dayCountMethod);
			if (this.debugLoggingEnabled) this.debugLogSubperiod(numberOfDays, subperiodInterest);
			sumOfInterests += subperiodInterest;
			this.currentRate = currentRate;
		} else {
			let numberOfDays = calculateDayCount(startDate, endDate);
			this.gpiTotalDays += numberOfDays;
			const dayCountMethod = this.dayCountDivisor === 360 ? "act/360" : "act/365";
			let subperiodInterest = calculatePeriodInterest(principal, rate, numberOfDays, dayCountMethod);
			if (this.debugLoggingEnabled) this.debugLog(`Period daily interest: ${subperiodInterest / numberOfDays}`);
			sumOfInterests += subperiodInterest;
			this.currentRate = rate;
		}
		if (this.debugLoggingEnabled) this.debugLog("Period total interest: ", sumOfInterests);
		this.gpiSumOfInterests += sumOfInterests;
		this.latestPeriodEndDate = endDate;
		return sumOfInterests;
	};
	getFirstEventAfterDate = (property, date, boundaryDate) => {
		for (const event of this.eventArray) {
			const eventDate = dateToInteger(event.date);
			const targetDate = dateToInteger(date);
			const boundaryDateInt = dateToInteger(boundaryDate);
			if (eventDate > targetDate && event.hasOwnProperty(property) && eventDate <= boundaryDateInt) return event;
			if (eventDate > boundaryDateInt) return false;
		}
		return false;
	};
	getLastRateEventOnOrBeforeDate = (date) => {
		const targetDateInt = dateToInteger(date);
		let lastEvent = null;
		let lastEventDate = 0;
		for (const event of this.eventArray) {
			const eventDate = dateToInteger(event.date);
			if (event.hasOwnProperty("rate") && eventDate <= targetDateInt && eventDate > lastEventDate) {
				lastEvent = event;
				lastEventDate = eventDate;
			}
		}
		return lastEvent;
	};
	handleLastPayment = (reduction, date, periodInterest, fee = 0, numDays, wasPayed) => {
		let installment;
		reduction += this.currentPrincipal;
		installment = reduction + periodInterest;
		this.sumOfReductions += reduction;
		const year = date.split(".")[2];
		if (!this.annualSummaries[year]) this.annualSummaries[year] = {
			total_principal: 0,
			total_interest: 0,
			total_fees: 0
		};
		this.annualSummaries[year].total_principal += reduction;
		this.annualSummaries[year].total_interest += periodInterest;
		this.annualSummaries[year].total_fees += fee;
		this.logPayment({
			date,
			rate: this.currentRate,
			installment,
			reduction,
			interest: periodInterest,
			principal: 0,
			fee,
			was_payed: wasPayed,
			num_days: numDays || null
		});
		this.currentPrincipal = 0;
		this.latestPaymentDate = date;
	};
	funcPayInstallment = (index, dateObj, installmentOrPrincipal, fee = 0, isFixedPrincipal = false) => {
		let accruedInterest;
		let paymentInterest;
		let reduction;
		let startDate, endDate;
		let numDays = 0;
		const isEarly = Boolean(this.eventArray[index].isEarlyPayment);
		if (isEarly) {
			if (this.latestCalculatedInterestDate === this.eventArray[index].date) accruedInterest = 0;
			else {
				startDate = dateObj.setCurrent(this.latestCalculatedInterestDate).getNext();
				endDate = this.eventArray[index].date;
				accruedInterest = this.getPeriodInterests(this.currentPrincipal, this.currentRate, startDate, endDate);
				numDays = calculateDayCount(startDate, endDate, false);
			}
			paymentInterest = accruedInterest;
		} else if (this.latestCalculatedInterestDate === this.eventArray[index].date) {
			accruedInterest = 0;
			paymentInterest = 0;
		} else {
			startDate = dateObj.setCurrent(this.latestCalculatedInterestDate).getNext();
			endDate = this.eventArray[index].date;
			accruedInterest = this.getPeriodInterests(this.currentPrincipal, this.currentRate, startDate, endDate);
			paymentInterest = accruedInterest;
			numDays = calculateDayCount(startDate, endDate, false);
		}
		if (installmentOrPrincipal === 0) reduction = 0;
		else if (isFixedPrincipal) reduction = installmentOrPrincipal;
		else reduction = installmentOrPrincipal - accruedInterest;
		if (reduction < 0) {
			if (isEarly) {
				paymentInterest = installmentOrPrincipal;
				reduction = 0;
			} else throw new Error(`Exception: installment ${this.round(installmentOrPrincipal)} is too small to cover the interest ${this.round(accruedInterest)}: ${startDate} - ${endDate}`);
		}
		this.sumOfInterests += accruedInterest;
		this.currentPrincipal -= reduction;
		this.latestCalculatedInterestDate = this.eventArray[index].date;
		this.latestPaymentDate = this.eventArray[index].date;
		if (this.currentPrincipal <= 0) {
			this.handleLastPayment(reduction, this.eventArray[index].date, paymentInterest, fee, numDays, this.eventArray[index].was_payed);
			return false;
		}
		const year = this.eventArray[index].date.split(".")[2];
		if (!this.annualSummaries[year]) this.annualSummaries[year] = {
			total_principal: 0,
			total_interest: 0,
			total_fees: 0
		};
		this.annualSummaries[year].total_principal += reduction;
		this.annualSummaries[year].total_interest += accruedInterest;
		this.annualSummaries[year].total_fees += fee;
		this.sumOfReductions += reduction;
		this.logPayment({
			date: this.eventArray[index].date,
			rate: this.currentRate,
			installment: reduction + paymentInterest,
			reduction,
			interest: paymentInterest,
			principal: this.currentPrincipal,
			fee,
			was_payed: this.eventArray[index].was_payed,
			num_days: numDays,
			isEarlyPayment: isEarly || void 0
		});
		return true;
	};
	/**
	* Calculate recurring payment amount using standard annuity formula or linear principal
	* Delegates to pure loanEngine module
	*/
	calculateRecurringAmount = ({ principal, rate, startDate, endDate, method }) => {
		return method === "equal_principal" ? calculateLinearPrincipal(principal, startDate, endDate) : calculateAnnuity(principal, rate, startDate, endDate);
	};
	/**
	* Calculate initial recurring payment from PaydownInit
	* Uses first_payment_date if available, otherwise start_date
	*/
	calculateInitialRecurringAmount = (data) => {
		return this.calculateRecurringAmount({
			principal: data.principal,
			rate: data.rate,
			startDate: data.start_date,
			endDate: data.end_date,
			method: data.recurring?.method
		});
	};
	setInit = (data) => {
		if (!(typeof data === "object" && data !== null)) throw new Error("setInit: invalid or missing init_obj");
		this.init.start_date = data.start_date;
		this.init.end_date = data.end_date;
		this.init.principal = data.principal;
		this.init.rate = data.rate;
		this.init.day_count_method = data.day_count_method || "act/360";
		if (data.recurring) {
			this.currentRecurringPayment = this.calculateInitialRecurringAmount(data);
			if (!data.recurring.first_payment_date) throw new Error("setInit: missing first recurring payment date");
			this.init.first_payment_date = data.recurring.first_payment_date;
			if (!numberIsValid(data.recurring.payment_day) || data.recurring.payment_day < 1 || data.recurring.payment_day > 31 || !Number.isInteger(data.recurring.payment_day)) throw new Error("setInit: invalid or missing first payment_day number");
			this.init.payment_day = data.recurring.payment_day;
			this.init.payment_method = data.recurring.method || "equal_installment";
		} else this.currentRecurringPayment = null;
		this.roundValues = data.round_values !== void 0 ? data.round_values : true;
		this.debugLoggingEnabled = data.debug_logging || false;
		this.initialFee = data.initial_fee || 0;
	};
	checkAndAddEvent = (event) => {
		if (!event.hasOwnProperty("date")) throw new Error("checkAndAddEvent: date missing from event");
		this.checkDate(event.date, "event");
		if (event.hasOwnProperty("rate")) {
			if (isNaN(event.rate) || typeof event.rate !== "number") throw new Error(`checkAndAddEvent: invalid rate in event ${event.date}`);
		}
		if (event.hasOwnProperty("recurring_amount")) {
			if (!numberIsValid(event.recurring_amount)) throw new Error(`checkAndAddEvent: invalid recurring_amount in event ${event.date}`);
		}
		if (event.hasOwnProperty("pay_installment")) {
			if (typeof event.pay_installment !== "number" || event.pay_installment <= 0 || isNaN(event.pay_installment)) throw new Error(`checkAndAddEvent: invalid pay_installment in event ${event.date}`);
			else {
				event.was_payed = event.isSimulatedPayment ? false : true;
				event.pay_recurring = true;
				if (!event.isEarlyPayment) {
					if (isEarlyPaymentByTitle(event.title)) event.isEarlyPayment = true;
					else if (typeof this.currentRecurringPayment === "number" && isSmallInstallment(event.pay_installment, this.currentRecurringPayment)) event.isEarlyPayment = true;
				}
			}
		}
		if (event.hasOwnProperty("pay_single_fee")) {
			if (!numberIsValid(event.pay_single_fee)) throw new Error(`checkAndAddEvent: invalid pay_single_fee in event ${event.date}`);
			if (event.was_payed === void 0) event.was_payed = event.isSimulatedPayment ? false : true;
		}
		if (event.hasOwnProperty("new_principal")) {
			if (!numberIsValid(event.new_principal)) throw new Error(`checkAndAddEvent: invalid new_principal in event ${event.date}`);
		}
		this.eventArray.push({ ...event });
	};
	addEvent = (event) => {
		if (!event.hasOwnProperty("date")) throw new Error("addEvent: date missing from event");
		this.eventArray.push({ ...event });
	};
	mergeEvents = () => {
		this.eventArray.sort(eventArraySorter);
		for (const event of this.eventArray) if (event.hasOwnProperty("rate")) this.rateHashMap[dateToInteger(event.date)] = event.rate;
		const merged = [];
		const allEvents = this.eventArray;
		for (const event of this.eventArray) {
			if (shouldSkipAutoRecurring(event, allEvents)) continue;
			const last = merged[merged.length - 1];
			if (last && dateToInteger(last.date) === dateToInteger(event.date) && canMergeEvents(last, event)) Object.assign(last, event);
			else merged.push({ ...event });
		}
		this.eventArray = merged;
	};
	checkFirstPaymentDate = () => {
		this.checkDate(this.init.first_payment_date, "1st recurring payment");
		if (dateToInteger(this.init.first_payment_date) <= dateToInteger(this.init.start_date)) throw new Error("checkFirstPaymentDate: first payment date must be after start date");
	};
	generatePaymentEventsTill = (date, lastPaymentDate) => {
		const dateObj = new Days(this.init.first_payment_date);
		const addEventIfValid = (eventDate) => {
			const eventDateInt = dateToInteger(eventDate);
			const lastPaymentDateInt = lastPaymentDate ? dateToInteger(lastPaymentDate) : null;
			if (!lastPaymentDate || eventDateInt > lastPaymentDateInt) this.addEvent({
				date: eventDate,
				pay_recurring: true
			});
		};
		addEventIfValid(dateObj.getCurrent());
		while (dateToInteger(dateObj.getNthMonthNthDay(this.recurringPaymentPeriod, this.init.payment_day)) <= dateToInteger(date)) addEventIfValid(dateObj.getCurrent());
	};
	checkEvents = () => {
		for (const event of this.eventArray) if (dateToInteger(event.date) <= dateToInteger(this.init.start_date)) throw new Error(`checkEvents: event date (${event.date}) before start date not allowed`);
	};
	debugLogPeriodStart = (startDate, totalNumberOfDays, principal, _rate) => {
		this.debugWrite(`New period starts ${startDate}`);
		this.debugWrite(`Days in period: ${totalNumberOfDays}`);
		this.debugWrite(`Remaining principal: ${this.round(principal)}`);
	};
	debugLogSubperiod = (numberOfDays, subperiodInterest, rateEventDate, newRate) => {
		this.debugWrite(`Subperiod days: ${numberOfDays}`);
		this.debugWrite(`Subperiod daily interest: ${this.round(subperiodInterest / numberOfDays)}`);
		this.debugWrite(`Subperiod total interest: ${this.round(subperiodInterest)}`);
		if (rateEventDate) this.debugWrite(`Rate changes ${rateEventDate}, new rate is ${newRate}`);
	};
	debugLog = (string, number) => {
		if (!isNumeric(number)) this.debugWrite(string);
		else this.debugWrite(string, this.round(number));
	};
	debugWrite = (string, number = "") => {
		if (this.debugPrintToConsole) {
			if (globalThis.process?.env?.NODE_ENV === "development") console.log(string, number);
		} else this.debugLogArray.push(string + number);
	};
	calculateToDate = (arrayOfEvents, arrayOfDebugPrints, lastPaymentDate) => {
		let installment;
		let finalInterest = 0;
		if (typeof this.init.principal !== "number" || isNaN(this.init.principal)) throw new Error("calculateToDate: principal must be number");
		if (this.init.principal === 0) throw new Error("calculateToDate: principal is missing");
		if (typeof this.init.rate !== "number" || isNaN(this.init.rate)) throw new Error("calculateToDate: rate must be number");
		this.paymentLoggingEnabled = Array.isArray(arrayOfEvents);
		this.debugPrintToConsole = !Array.isArray(arrayOfDebugPrints);
		this.sumOfInterests = 0;
		this.sumOfReductions = 0;
		this.gpiSumOfInterests = 0;
		this.interestPaid = 0;
		this.sumOfReductionsAfterPaid = 0;
		this.hasAnyPrincipalState = false;
		this.annualSummaries = {};
		this.loggedRateChangeEvents.clear();
		const dateObj = new Days();
		this.checkDate(this.init.start_date, "start");
		this.checkDate(this.init.end_date, "end");
		if (this.currentRecurringPayment !== null) {
			this.checkFirstPaymentDate();
			this.generatePaymentEventsTill(this.init.end_date, lastPaymentDate);
		}
		this.addEvent({
			date: this.init.end_date,
			ending: true
		});
		this.mergeEvents();
		this.checkEvents();
		if (this.init.day_count_method === "act/360") this.dayCountDivisor = 360;
		else if (this.init.day_count_method === "act/365") this.dayCountDivisor = 365;
		else throw new Error(`invalid day count method: ${this.init.day_count_method}`);
		this.latestCalculatedInterestDate = dateObj.setCurrent(this.init.start_date).getPrev();
		this.latestPeriodEndDate = this.latestCalculatedInterestDate;
		this.totalNumberOfDays = 0;
		this.gpiTotalDays = 0;
		this.logPayment({
			date: this.init.start_date,
			rate: this.init.rate,
			installment: "-",
			reduction: "-",
			interest: "-",
			principal: this.init.principal,
			fee: this.initialFee
		});
		const startYear = this.init.start_date.split(".")[2];
		if (!this.annualSummaries[startYear]) this.annualSummaries[startYear] = {
			total_principal: 0,
			total_interest: 0,
			total_fees: 0
		};
		this.annualSummaries[startYear].total_fees += this.initialFee;
		this.currentPrincipal = this.init.principal;
		this.effectivePrincipal = this.init.principal;
		this.remainingPrincipalAfterPaid = this.init.principal;
		this.currentRate = this.init.rate;
		this.sumOfFees = this.initialFee;
		for (let index = 0; index < this.eventArray.length; index++) {
			const event = this.eventArray[index];
			if (this.currentPrincipal <= 0 && !event.hasOwnProperty("ending")) break;
			if (event.hasOwnProperty("rate")) {
				const newRate = event.rate;
				const currentRateNum = this.currentRate;
				const newRateNum = typeof newRate === "number" ? newRate : parseFloat(String(newRate));
				const rateChanged = !isNaN(currentRateNum) && !isNaN(newRateNum) && Math.abs(newRateNum - currentRateNum) > .001;
				if (!event.hasOwnProperty("pay_recurring")) {
					const eventDateInt = dateToInteger(event.date);
					if (!this.loggedRateChangeEvents.has(eventDateInt)) {
						this.logPayment({
							date: event.date,
							rate: newRate,
							installment: "-",
							reduction: "-",
							interest: "-",
							principal: this.currentPrincipal,
							fee: "-"
						});
						this.loggedRateChangeEvents.add(eventDateInt);
					}
				}
				if (this.currentRecurringPayment !== null && !event.hasOwnProperty("recurring_amount") && rateChanged && !event.hasOwnProperty("pay_recurring")) try {
					const currentPrincipalNum = this.currentPrincipal;
					if (isNaN(currentPrincipalNum) || currentPrincipalNum <= 0) throw new Error(`Invalid current principal: ${this.currentPrincipal}`);
					const oldPayment = this.currentRecurringPayment;
					const recalculationResult = recalculateAfterRateChange({
						currentPrincipal: currentPrincipalNum,
						currentPayment: oldPayment,
						oldRate: currentRateNum,
						newRate: newRateNum,
						rateChangeDate: event.date,
						loanEndDate: this.init.end_date,
						applyPaymentFirst: false,
						method: this.init.payment_method
					});
					this.currentRecurringPayment = recalculationResult.newPayment;
					if (this.debugLoggingEnabled) this.debugWrite(`[RATE CHANGE] ${event.date}: Rate ${currentRateNum}% -> ${newRateNum}%. Recalculated payment: ${oldPayment} -> ${recalculationResult.newPayment}. Remaining principal: ${currentPrincipalNum}, Remaining months: ${recalculationResult.remainingMonths}`);
				} catch (error) {
					if (this.debugLoggingEnabled) this.debugWrite(`[RATE CHANGE ERROR] ${event.date}: Failed to recalculate payment. Error: ${error}. Keeping: ${this.currentRecurringPayment}`);
				}
			}
			if (event.hasOwnProperty("recurring_amount")) {
				if (this.currentRecurringPayment === null) throw new Error("Can't do recurring_amount: initial recurring data missing or invalid!");
				this.currentRecurringPayment = event.recurring_amount;
			}
			if (event.hasOwnProperty("pay_single_fee")) {
				this.sumOfFees += event.pay_single_fee;
				this.currentSingleFee = event.pay_single_fee;
				const feeYear = event.date.split(".")[2];
				if (!this.annualSummaries[feeYear]) this.annualSummaries[feeYear] = {
					total_principal: 0,
					total_interest: 0,
					total_fees: 0
				};
				this.annualSummaries[feeYear].total_fees += event.pay_single_fee;
			} else this.currentSingleFee = 0;
			if (event.hasOwnProperty("payment_method")) {
				if (event.payment_method === "equal_installment" || event.payment_method === "equal_principal") {
					this.init.payment_method = event.payment_method;
					if (this.currentRecurringPayment !== null && !event.hasOwnProperty("recurring_amount")) {
						const rateFromEvent = event.hasOwnProperty("rate") && event.rate != null ? event.rate : NaN;
						const rateForCalc = !isNaN(rateFromEvent) ? rateFromEvent : this.currentRate;
						const principalForCalc = Number(this.currentPrincipal);
						this.currentRecurringPayment = this.calculateRecurringAmount({
							principal: principalForCalc,
							rate: rateForCalc,
							startDate: event.date,
							endDate: this.init.end_date,
							method: this.init.payment_method
						});
					}
				} else throw new Error(`invalid payment method in event: ${event.payment_method}`);
			}
			if (event.hasOwnProperty("new_principal")) {
				if (typeof event.new_principal !== "number" || isNaN(event.new_principal) || event.new_principal < 0) throw new Error(`invalid new_principal in event: ${event.date}`);
				this.accrueInterestUntil(dateObj, event.date);
				this.currentPrincipal = event.new_principal;
				this.effectivePrincipal = event.new_principal;
				this.remainingPrincipalAfterPaid = event.new_principal;
				const rateForLog = event.hasOwnProperty("rate") && event.rate != null ? event.rate : NaN;
				this.logPayment({
					date: event.date,
					rate: !isNaN(rateForLog) ? rateForLog : this.currentRate,
					installment: "-",
					reduction: "-",
					interest: "-",
					principal: this.currentPrincipal,
					fee: "-",
					was_payed: event.was_payed
				});
				if (this.currentPrincipal <= 0) break;
				if (this.currentRecurringPayment !== null && !event.hasOwnProperty("recurring_amount")) {
					const rateFromEvent = event.hasOwnProperty("rate") && event.rate != null ? event.rate : NaN;
					const rateForNewPrincipal = !isNaN(rateFromEvent) ? rateFromEvent : this.currentRate;
					this.currentRecurringPayment = this.calculateRecurringAmount({
						principal: Number(this.currentPrincipal),
						rate: rateForNewPrincipal,
						startDate: event.date,
						endDate: this.init.end_date,
						method: this.init.payment_method
					});
				}
			}
			if (event.hasOwnProperty("pay_recurring")) {
				if (this.currentRecurringPayment === null) throw new Error("Can't do pay_recurring: initial recurring data missing or invalid!");
				this.sumOfFees += this.currentRecurringFee;
				if (this.init.payment_method === "equal_installment" || this.init.payment_method === "equal_principal") {
					const hasExplicitInstallment = event.hasOwnProperty("pay_installment") && typeof event.pay_installment === "number" && !isNaN(event.pay_installment) && event.pay_installment > 0;
					installment = hasExplicitInstallment ? event.pay_installment : this.currentRecurringPayment;
					const principalBeforePayment = typeof this.currentPrincipal === "number" ? this.currentPrincipal : parseFloat(String(this.currentPrincipal));
					if (!this.funcPayInstallment(index, dateObj, installment, this.currentRecurringFee, this.init.payment_method === "equal_principal" && !hasExplicitInstallment)) break;
					if (event.hasOwnProperty("rate")) {
						const newRate = event.rate;
						const newRateNum = typeof newRate === "number" ? newRate : parseFloat(String(newRate));
						const principalAfterPayment = typeof this.currentPrincipal === "number" ? this.currentPrincipal : parseFloat(String(this.currentPrincipal));
						if (!event.hasOwnProperty("recurring_amount") && principalAfterPayment < principalBeforePayment && !isNaN(principalAfterPayment) && principalAfterPayment > 0) try {
							const currentRateNum = typeof this.currentRate === "string" ? parseFloat(String(this.currentRate)) : Number(this.currentRate);
							const oldPayment = this.currentRecurringPayment;
							const recalculationResult = recalculateAfterRateChange({
								currentPrincipal: principalAfterPayment,
								currentPayment: oldPayment,
								oldRate: currentRateNum,
								newRate: newRateNum,
								rateChangeDate: event.date,
								loanEndDate: this.init.end_date,
								applyPaymentFirst: false,
								method: this.init.payment_method
							});
							this.currentRecurringPayment = recalculationResult.newPayment;
							if (this.debugLoggingEnabled) this.debugWrite(`[RATE CHANGE WITH PAYMENT] ${event.date}: Applied payment ${installment} with OLD rate ${currentRateNum}%. Principal: ${principalBeforePayment} -> ${principalAfterPayment}. Recalculated payment with NEW rate ${newRateNum}%: ${oldPayment} -> ${recalculationResult.newPayment}. Remaining months: ${recalculationResult.remainingMonths}`);
						} catch (error) {
							if (this.debugLoggingEnabled) this.debugWrite(`[RATE CHANGE WITH PAYMENT ERROR] ${event.date}: Failed to recalculate payment after applying payment. Error: ${error}. Keeping: ${this.currentRecurringPayment}`);
						}
					}
				} else throw new Error(`invalid payment method: ${this.init.payment_method}`);
			}
			if (this.currentSingleFee) {
				if (!event.hasOwnProperty("ending")) {
					let rateForFeeEvent = this.currentRate;
					const lastRateEvent = this.getLastRateEventOnOrBeforeDate(event.date);
					if (lastRateEvent && lastRateEvent.rate !== void 0) rateForFeeEvent = lastRateEvent.rate;
					this.logPayment({
						date: event.date,
						rate: rateForFeeEvent,
						installment: "-",
						reduction: "-",
						interest: "-",
						principal: this.currentPrincipal,
						fee: this.currentSingleFee,
						was_payed: event.was_payed
					});
					this.currentSingleFee = 0;
				}
			}
			if (event.hasOwnProperty("ending")) {
				if (!event.hasOwnProperty("pay_recurring") && !event.hasOwnProperty("pay_installment")) {
					const interestStartDate = dateObj.setCurrent(this.latestCalculatedInterestDate).getNext();
					const shouldAccrueFinalInterest = dateToInteger(interestStartDate) <= dateToInteger(event.date);
					finalInterest = shouldAccrueFinalInterest ? this.getPeriodInterests(this.currentPrincipal, this.currentRate, interestStartDate, event.date) : 0;
					this.sumOfInterests += finalInterest;
					const numDays = shouldAccrueFinalInterest ? calculateDayCount(interestStartDate, event.date) : 0;
					const endingYear = event.date.split(".")[2];
					if (!this.annualSummaries[endingYear]) this.annualSummaries[endingYear] = {
						total_principal: 0,
						total_interest: 0,
						total_fees: 0
					};
					this.annualSummaries[endingYear].total_interest += finalInterest;
					this.annualSummaries[endingYear].total_principal += this.currentPrincipal;
					this.logPayment({
						date: event.date,
						rate: this.currentRate,
						installment: "-",
						reduction: "-",
						interest: finalInterest,
						principal: this.currentPrincipal,
						fee: this.currentSingleFee,
						num_days: numDays
					});
					this.latestCalculatedInterestDate = this.init.end_date;
				} else this.latestCalculatedInterestDate = this.latestPaymentDate;
				break;
			}
		}
		if (Math.abs(this.gpiSumOfInterests - this.sumOfInterests) > 1e-10) throw new Error(`Sum of interests mismatch: ${this.gpiSumOfInterests} vs. ${this.sumOfInterests}`);
		if (this.gpiTotalDays !== this.totalNumberOfDays) throw new Error(`Day count mismatch, gpiTotalDays: ${this.gpiTotalDays} totalNumberOfDays: ${this.totalNumberOfDays}`);
		if (this.paymentLoggingEnabled && arrayOfEvents) arrayOfEvents.push(...this.paymentLogArray);
		if (this.debugLoggingEnabled && !this.debugPrintToConsole && arrayOfDebugPrints) arrayOfDebugPrints.push(...this.debugLogArray);
		return [
			this.sumOfInterests,
			this.sumOfReductions,
			this.currentPrincipal,
			this.latestCalculatedInterestDate,
			this.latestPaymentDate,
			finalInterest,
			this.sumOfFees,
			this.annualSummaries,
			this.interestPaid
		];
	};
};
function Paydown() {
	return { calculate: function(initObj, eventsArray, paymentsArray, debugArray) {
		const paydown = new PaydownCalculator();
		paydown.setInit(initObj);
		let localArray = [];
		let lastPaymentDate;
		if (eventsArray) {
			const lastEventByDate = eventsArray.filter((event) => event.pay_installment !== void 0 && !event.isSimulatedPayment).sort((a, b) => paydown.parseDate(b.date).getTime() - paydown.parseDate(a.date).getTime())[0];
			lastPaymentDate = lastEventByDate ? lastEventByDate.date : void 0;
			localArray = eventsArray.slice();
		}
		while (localArray[0]) paydown.checkAndAddEvent(localArray.shift());
		let interests, reductions, remainingPrincipal, actualEndDate, latestPaymentDate, finalInterest, fees, annualSummaries, interestPaid;
		try {
			[interests, reductions, remainingPrincipal, actualEndDate, latestPaymentDate, finalInterest, fees, annualSummaries, interestPaid] = paydown.calculateToDate(paymentsArray, debugArray, lastPaymentDate);
		} catch (err) {
			throw err;
		}
		const sumOfReductionsAfterPaid = paydown.getSumOfReductionsAfterPaid();
		const remainingPrincipalAfterPaid = paydown.getHasAnyPrincipalState() ? paydown.getRemainingPrincipalAfterPaid() : paydown.getEffectivePrincipal() || initObj.principal;
		let sumOfInstallments;
		/**
		* FORMATTING LAYER: Round values to 2 decimals ONLY for UI/output
		*
		* BANKING-GRADE PRECISION ARCHITECTURE:
		*
		* All core financial calculations above maintain full floating-point precision.
		* Rounding is intentionally deferred until this final output layer for the following
		* critical reasons:
		*
		* 1. CUMULATIVE ROUNDING ERROR PREVENTION:
		*    - Each intermediate rounding introduces a small error (typically ±0.005)
		*    - Over 360 monthly payments, these errors compound significantly
		*    - Example: 0.005 error × 360 payments = 1.80 discrepancy
		*    - This violates banking accuracy requirements (must be within ±0.01)
		*
		* 2. INTEREST CALCULATION ACCURACY:
		*    - Interest = Principal × Rate × Time
		*    - Rounding principal prematurely causes interest calculation errors
		*    - These errors compound exponentially over the loan term
		*    - Can result in regulatory violations (usury law compliance)
		*
		* 3. BALANCE RECONCILIATION REQUIREMENTS:
		*    - Loan balances must reconcile to the penny across all systems
		*    - Rounding intermediate values causes reconciliation failures
		*    - Requires manual adjustments (not acceptable in automated systems)
		*    - Audit trails must show exact calculation paths
		*
		* 4. REGULATORY COMPLIANCE (Basel III, IFRS):
		*    - Financial calculations must maintain precision until presentation
		*    - Rounding intermediate values violates accounting standards
		*    - Can lead to audit findings and regulatory penalties
		*    - Must produce identical results across all platforms
		*
		* 5. CROSS-SYSTEM CONSISTENCY:
		*    - Core calculations must be identical across all systems
		*    - Rounding at calculation time introduces platform variations
		*    - Rounding only at display ensures consistent core results
		*    - Critical for multi-system banking architectures
		*
		* IMPLEMENTATION:
		* - All internal calculations use raw floating-point values
		* - Payment log entries store unrounded values
		* - Only final return values are rounded for display
		* - This ensures calculation accuracy while meeting display requirements
		*/
		if (initObj.hasOwnProperty("round_values")) {
			if (initObj.round_values) {
				sumOfInstallments = funcRound(interests + reductions - finalInterest);
				interests = funcRound(interests);
				reductions = funcRound(reductions);
				remainingPrincipal = funcRound(remainingPrincipal);
				finalInterest = funcRound(finalInterest);
				fees = funcRound(fees);
				interestPaid = funcRound(interestPaid);
				for (const year in annualSummaries) {
					annualSummaries[year].total_principal = funcRound(annualSummaries[year].total_principal);
					annualSummaries[year].total_interest = funcRound(annualSummaries[year].total_interest);
					annualSummaries[year].total_fees = funcRound(annualSummaries[year].total_fees);
				}
			} else sumOfInstallments = interests + reductions - finalInterest;
		} else {
			sumOfInstallments = funcRound(interests + reductions - finalInterest);
			interests = funcRound(interests);
			reductions = funcRound(reductions);
			remainingPrincipal = funcRound(remainingPrincipal);
			finalInterest = funcRound(finalInterest);
			fees = funcRound(fees);
			interestPaid = funcRound(interestPaid);
			for (const year in annualSummaries) {
				annualSummaries[year].total_principal = funcRound(annualSummaries[year].total_principal);
				annualSummaries[year].total_interest = funcRound(annualSummaries[year].total_interest);
				annualSummaries[year].total_fees = funcRound(annualSummaries[year].total_fees);
			}
		}
		const balanceTolerance = .01;
		if (Math.abs(remainingPrincipal) > balanceTolerance) {
			const warning = `[BALANCE VALIDATION WARNING] Final remaining balance (${remainingPrincipal}) is outside tolerance (±${balanceTolerance}). Expected: 0 ± ${balanceTolerance}`;
			if (initObj.debug_logging && debugArray) debugArray.push(warning);
		}
		if (interestPaid < 0) {
			const warning = `[INTEREST VALIDATION WARNING] Total interest paid (${interestPaid}) is negative. This is unexpected.`;
			if (initObj.debug_logging && debugArray) debugArray.push(warning);
		}
		return {
			sum_of_interests: interests,
			sum_of_reductions: reductions,
			sum_of_installments: sumOfInstallments,
			remaining_principal: remainingPrincipal,
			effective_principal: paydown.getEffectivePrincipal() || initObj.principal,
			remaining_principal_after_paid: remainingPrincipalAfterPaid,
			sum_of_reductions_after_paid: sumOfReductionsAfterPaid,
			days_calculated: paydown.getTotalNumberOfDays(),
			actual_end_date: zeroFillDate(actualEndDate),
			latest_payment_date: zeroFillDate(latestPaymentDate),
			unpaid_interest: finalInterest,
			current_interest_due: finalInterest,
			interest_paid: interestPaid,
			sum_of_fees: fees,
			annual_summaries: annualSummaries
		};
	} };
}
// src/features/loans/utils/amortization.ts
/**
* Pure amortization logic: build inputs and run Paydown once.
* Deterministic and memoizable by callers (useAmortization hook).
*/
init_utils();
/** Build PaydownInit from API loan. Pure. */
function buildLoanDataFromApiLoan(loan) {
	if (!loan?.sdt || !loan?.edt) return null;
	const base = {
		start_date: transformDateFormat(loan.sdt),
		end_date: transformDateFormat(loan.edt),
		principal: transformToNumber(loan.fp ?? 0),
		rate: transformToNumber(loan.fr ?? 0),
		day_count_method: "act/365"
	};
	if (loan.fif != null && loan.fif !== "") base.initial_fee = transformToNumber(loan.fif);
	if (loan.pdt && loan.frpd != null) base.recurring = {
		first_payment_date: transformDateFormat(loan.pdt),
		payment_day: transformToNumber(loan.frpd),
		method: loan.fpm === "equal_principal" ? "equal_principal" : "equal_installment"
	};
	return base;
}
/** Whether an API payment item is early (flag or title). Pure. */
function isEarlyPaymentFromApiItem(item) {
	return Number(item.fiep ?? 0) === 1 || isEarlyPaymentByTitle(item.title);
}
/** Build PaydownEvent[] from API payment items. Pure. */
function buildEventsFromApiPayments(payments) {
	if (!payments?.length) return [];
	return [...payments].sort((a, b) => {
		const dateA = new Date(a.fdt || 0).getTime();
		const dateB = new Date(b.fdt || 0).getTime();
		if (dateA !== dateB) return dateA - dateB;
		const earlyA = isEarlyPaymentFromApiItem(a) ? 1 : 0;
		const earlyB = isEarlyPaymentFromApiItem(b) ? 1 : 0;
		if (earlyA !== earlyB) return earlyA - earlyB;
		return (a.cr ?? dateA) - (b.cr ?? dateB);
	}).map((item, index) => {
		const isSimulatedPayment = Number(item.fisp ?? 0) !== 0;
		const isEarly = isEarlyPaymentFromApiItem(item);
		const event = {
			date: transformDateFormat(item.fdt ?? ""),
			isSimulatedPayment,
			isEarlyPayment: isEarly || void 0,
			event_order: index
		};
		if (item.fr != null && item.fr !== "") event.rate = transformToNumber(item.fr);
		if (item.fpi != null && item.fpi !== "") event.pay_installment = transformToNumber(item.fpi);
		if (item.fpsf != null && item.fpsf !== "") event.pay_single_fee = transformToNumber(item.fpsf);
		if (item.fnra != null && item.fnra !== "") event.recurring_amount = transformToNumber(item.fnra);
		if (item.fnp != null && item.fnp !== "") event.new_principal = transformToNumber(item.fnp);
		if (item.fpm === "equal_installment" || item.fpm === "equal_principal") event.payment_method = item.fpm;
		if (item.title != null) event.title = item.title;
		if (isSimulatedPayment && event.pay_installment == null) event.pay_recurring = true;
		return event;
	});
}
function parseSchedulePrincipal(value) {
	if (value == null || value === "-" || value === "") return NaN;
	const num = typeof value === "number" ? value : Number(value);
	return Number.isFinite(num) ? num : NaN;
}
/** Remove forecast rows after the loan is fully paid off (principal reaches 0). */
function truncateScheduleAfterPayoff(schedule) {
	let cutoff = -1;
	for (let i = 0; i < schedule.length; i++) {
		const row = schedule[i];
		if ("type" in row && row.type === "annual_summary") continue;
		if (row.was_payed !== true) continue;
		const principal = parseSchedulePrincipal(row.principal);
		if (Number.isFinite(principal) && principal <= .01) {
			cutoff = i;
			break;
		}
	}
	if (cutoff === -1) return schedule;
	return schedule.slice(0, cutoff + 1);
}
/**
* Run Paydown once. Pure and deterministic for given (loanData, events).
* Returns schedule in the same order as Paydown (mutates then returns the array).
*/
function calculateAmortization(loanData, events) {
	const schedule = [];
	return {
		paydown: Paydown().calculate(loanData, events, schedule),
		schedule: truncateScheduleAfterPayoff(schedule)
	};
}
/**
* Run Paydown once, but without building the schedule (much faster for list views).
*/
function calculatePaydownOnly(loanData, events) {
	return Paydown().calculate(loanData, events);
}
/**
* Interest saved by extra/early payments vs. the same loan with only regular payments.
* Returns 0 when there is no meaningful savings.
*/
function calculateInterestSavings(loan, payments) {
	if (!loan?.sdt || !loan?.edt) return 0;
	if (!(payments.some(isEarlyPaymentFromApiItem) || payments.some((item) => Number(item.fisp ?? 0) !== 0))) return 0;
	const loanData = buildLoanDataFromApiLoan(loan);
	if (!loanData) return 0;
	try {
		const scheduledPayments = payments.filter((item) => !isEarlyPaymentFromApiItem(item) && Number(item.fisp ?? 0) === 0);
		const withExtra = calculatePaydownOnly(loanData, buildEventsFromApiPayments(payments));
		const withoutExtra = calculatePaydownOnly(loanData, buildEventsFromApiPayments(scheduledPayments));
		const interestWithExtra = withExtra.sum_of_interests ?? 0;
		const interestWithoutExtra = withoutExtra.sum_of_interests ?? 0;
		const savings = interestWithoutExtra - interestWithExtra;
		if (!Number.isFinite(savings) || savings <= 0) return 0;
		return Math.min(savings, interestWithoutExtra);
	} catch {
		return 0;
	}
}
var REGULAR_PAYMENT_TITLE = "Regular";
/** Convert paydown schedule date (DD.MM.YYYY) to HTML date input format (YYYY-MM-DD). */
function scheduleDateToFormDate(ddmmyyyy) {
	const parts = ddmmyyyy.split(".");
	if (parts.length !== 3) return ddmmyyyy;
	const [day, month, year] = parts;
	return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
function roundToCents(value) {
	return Math.round(value * 100) / 100;
}
function parseScheduleInstallment(value) {
	if (value == null || value === "-" || value === "") return null;
	const num = typeof value === "number" ? value : Number(value);
	return Number.isFinite(num) && num > 0 ? roundToCents(num) : null;
}
/** First unpaid schedule row with a valid installment — the next regular payment. */
function getNextRegularPayment(schedule) {
	for (const row of schedule) {
		if ("type" in row && row.type === "annual_summary") continue;
		if (row.was_payed === true) continue;
		const installment = parseScheduleInstallment(row.installment);
		if (installment == null) continue;
		if (!row.date || typeof row.date !== "string") continue;
		return {
			title: REGULAR_PAYMENT_TITLE,
			date: row.date,
			installment
		};
	}
	return null;
}
// src/features/loans/utils/loanSnapshot.ts
function parseScheduleDateToUtcMs(date) {
	const parts = (date ?? "").split(".");
	if (parts.length !== 3) return null;
	const [dd, mm, yyyy] = parts.map((p) => Number(p));
	if (!dd || !mm || !yyyy) return null;
	return Date.UTC(yyyy, mm - 1, dd);
}
function isScheduleRow$1(row) {
	return !("type" in row && row.type === "annual_summary");
}
function parseRateFromRow(row) {
	const rateRaw = row.rate;
	if (rateRaw === "-" || rateRaw == null || rateRaw === "") return null;
	const r = typeof rateRaw === "number" ? rateRaw : Number(rateRaw);
	return Number.isFinite(r) && r >= 0 ? r : null;
}
/** Latest effective rate in the schedule on or before asOfDate (defaults to today). */
function getEffectiveRateFromSchedule(schedule, asOfDate) {
	if (!schedule.length) return null;
	const todayUtc = asOfDate ? Date.UTC(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate()) : Date.UTC((/* @__PURE__ */ new Date()).getFullYear(), (/* @__PURE__ */ new Date()).getMonth(), (/* @__PURE__ */ new Date()).getDate());
	for (let i = schedule.length - 1; i >= 0; i--) {
		const row = schedule[i];
		if (!isScheduleRow$1(row) || !row.date) continue;
		const rowUtc = parseScheduleDateToUtcMs(row.date);
		if (rowUtc == null || rowUtc > todayUtc) continue;
		const r = parseRateFromRow(row);
		if (r != null) return r;
	}
	for (let i = schedule.length - 1; i >= 0; i--) {
		const row = schedule[i];
		if (!isScheduleRow$1(row)) continue;
		const r = parseRateFromRow(row);
		if (r != null) return r;
	}
	return null;
}
// src/ai/loanScenarios.ts
init_utils();
init_data();
var HYPOTHETICAL_ORDER = 1e6;
var toIso = (ddmmyyyy) => scheduleDateToFormDate(ddmmyyyy);
var toEngineDate = (iso) => transformDateFormat(iso);
var addDays = (iso, days) => {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
/** Whole calendar months from a to b (negative when b is earlier). */
var monthsBetween = (a, b) => {
	const [ya, ma, da] = a.split("-").map(Number);
	const [yb, mb, db] = b.split("-").map(Number);
	let months = (yb - ya) * 12 + (mb - ma);
	if (months > 0 && db < da) months--;
	if (months < 0 && db > da) months++;
	return months;
};
var daysBetween$1 = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
var isPlannedItem = (item) => Number(item.fisp ?? 0) !== 0;
var num = (value) => {
	if (value == null || value === "-" || value === "") return NaN;
	const n = typeof value === "number" ? value : Number(value);
	return Number.isFinite(n) ? n : NaN;
};
var isSummaryRow = (row) => "type" in row && row.type === "annual_summary";
/** Last payment date of a schedule, or the contract end when principal is left. */
var payoffDateOf = (schedule, endIso) => {
	let last = "";
	let remaining = 0;
	for (const row of schedule) {
		if (isSummaryRow(row) || !row.date) continue;
		const principal = num(row.principal);
		if (Number.isFinite(principal)) remaining = principal;
		if (num(row.installment) > 0) last = toIso(String(row.date));
	}
	return remaining > 1 || !last ? endIso : last;
};
/** Interest on rows not paid yet, including interest accrued until the contract end. */
var futureInterestOf = (schedule) => schedule.reduce((sum, row) => {
	if (isSummaryRow(row) || row.was_payed === true) return sum;
	const interest = num(row.interest);
	return Number.isFinite(interest) ? sum + interest : sum;
}, 0);
function toResult(paydown, schedule, endIso, applied) {
	const appliedSet = new Set(applied);
	const rows = [];
	let futureInterest = 0;
	let balloon = 0;
	for (const row of schedule) {
		if (isSummaryRow(row) || !row.date) continue;
		const paid = row.was_payed === true;
		const interest = num(row.interest);
		if (!paid && Number.isFinite(interest)) futureInterest += interest;
		const remaining = num(row.principal);
		if (Number.isFinite(remaining)) balloon = remaining;
		const installment = num(row.installment);
		if (!(installment > 0)) continue;
		const date = toIso(String(row.date));
		const hypothetical = !paid && appliedSet.has(date);
		rows.push({
			date,
			installment,
			principal: num(row.reduction) || 0,
			interest: Number.isFinite(interest) ? interest : 0,
			remaining: Number.isFinite(remaining) ? remaining : 0,
			fee: num(row.fee) || 0,
			rate: num(row.rate) || 0,
			paid,
			extra: Boolean(row.isEarlyPayment) || hypothetical,
			hypothetical
		});
	}
	const left = balloon > 1 ? balloon : 0;
	return {
		rows,
		totalInterest: paydown.sum_of_interests ?? 0,
		futureInterest,
		payoffDate: left || !rows.length ? endIso : rows[rows.length - 1].date,
		balloon: left,
		regularLeft: rows.filter((row) => !row.paid && !row.extra).length,
		applied,
		paydown
	};
}
/** First unpaid regular installment due after a date. */
var regularAfter = (result, date) => result.rows.find((row) => !row.paid && !row.extra && row.date > date) || null;
var nextRegular = (result) => result.rows.find((row) => !row.paid && !row.extra) || null;
var clampPercent = (value) => Math.max(0, Math.min(100, value));
var roundPercent = (value) => Math.round(value * 100) / 100;
var money = (value) => Math.round(Math.max(0, value) * 100) / 100;
/** Progress of one schedule (current plan or a what-if) at a date. */
function progressOfResult(result, asOf, fallbackPrincipal = 0) {
	const rows = [...result.rows].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
	if (!rows.length) return null;
	const total = rows.reduce((sum, row) => sum + row.installment, 0) + result.balloon;
	const principal = result.paydown?.effective_principal || fallbackPrincipal || rows[0].remaining + rows[0].principal;
	const regularRows = rows.filter((row) => !row.extra);
	let paid = 0;
	let remaining = principal;
	let due = 0;
	let rate = rows[0].rate || 0;
	let remainingInterest = 0;
	for (const row of rows) {
		if (row.date <= asOf) {
			paid += row.installment;
			remaining = row.remaining;
			if (row.rate > 0) rate = row.rate;
			if (!row.extra) due++;
			continue;
		}
		remainingInterest += row.interest;
	}
	return {
		progressPercent: total > 0 ? roundPercent(clampPercent(paid / total * 100)) : 0,
		principalRepaidPercent: principal > 0 ? roundPercent(clampPercent((1 - remaining / principal) * 100)) : 0,
		remainingPrincipal: Math.round(Math.max(0, remaining)),
		remainingInterest: money(remainingInterest),
		dailyInterest: money(Math.max(0, remaining) * (rate / 100) / 365),
		rate,
		installmentsDue: due,
		installmentsAlreadyPaid: regularRows.filter((row) => row.paid).length,
		installmentsTotal: regularRows.length
	};
}
/** Progress of the current schedule at a date. Same numbers as the assistant's get_loan_progress. */
function progressAtDate(sim, asOf, fallbackPrincipal = 0) {
	return progressOfResult(sim.baseline(), asOf, fallbackPrincipal);
}
var LoanSimulator = class {
	source;
	loanData;
	startIso;
	endIso;
	baselines = /* @__PURE__ */ new Map();
	constructor(source, loanData) {
		this.source = source;
		this.loanData = loanData;
		this.startIso = toIso(loanData.start_date);
		this.endIso = toIso(loanData.end_date);
	}
	baseline(includePlanned = true) {
		let result = this.baselines.get(includePlanned);
		if (!result) {
			result = this.run({ includePlanned });
			this.baselines.set(includePlanned, result);
		}
		return result;
	}
	/** Earliest sensible date for a hypothetical event: today, but inside the loan. */
	defaultDate() {
		const today = localToday();
		return today > this.startIso ? today : addDays(this.startIso, 1);
	}
	/** Payment method in effect on a date (method-change events included). */
	methodAt(date) {
		let method = this.source.loan.fpm === "equal_principal" ? "equal_principal" : "equal_installment";
		const changes = this.source.items.filter((item) => item.fpm === "equal_principal" || item.fpm === "equal_installment").map((item) => ({
			date: String(item.fdt || "").slice(0, 10),
			method: item.fpm
		})).filter((change) => change.date && change.date <= date).sort((a, b) => a.date < b.date ? -1 : 1);
		if (changes.length) method = changes[changes.length - 1].method;
		return method;
	}
	run(input = {}) {
		const includePlanned = input.includePlanned !== false;
		const events = buildEventsFromApiPayments(this.source.items.filter((item) => (includePlanned || !isPlannedItem(item)) && !input.excludeItem?.(item)));
		let order = HYPOTHETICAL_ORDER;
		const rateChanges = [...input.rateChanges || [], ...input.rateChange ? [input.rateChange] : []];
		const regularDates = new Set(input.payments?.length ? this.baseline(includePlanned).rows.filter((row) => !row.paid && !row.extra).map((row) => row.date) : []);
		const taken = /* @__PURE__ */ new Set();
		const applied = [];
		const rateDates = [];
		const placed = [];
		for (const payment of input.payments || []) {
			if (!(payment.amount > 0)) continue;
			let date = payment.date > this.startIso ? payment.date : addDays(this.startIso, 1);
			while (regularDates.has(date) || taken.has(date)) date = addDays(date, 1);
			taken.add(date);
			applied.push(date);
			placed.push({
				at: date,
				payment
			});
		}
		const overlays = [];
		for (const payment of placed) overlays.push({
			at: payment.at,
			kind: 0,
			payment: payment.payment
		});
		for (const recurring of input.recurringAmounts || []) overlays.push({
			at: recurring.date,
			kind: 1,
			recurring
		});
		for (const rate of rateChanges) overlays.push({
			at: rate.date,
			kind: 2,
			rate
		});
		overlays.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.kind - b.kind);
		for (const overlay of overlays) {
			if (overlay.kind === 0) {
				events.push({
					date: toEngineDate(overlay.at),
					pay_installment: overlay.payment.amount,
					isEarlyPayment: true,
					isSimulatedPayment: true,
					event_order: order++
				});
				continue;
			}
			if (overlay.kind === 1) {
				events.push({
					date: toEngineDate(overlay.recurring.date),
					recurring_amount: overlay.recurring.amount,
					event_order: order++
				});
				continue;
			}
			const { paydown, schedule } = calculateAmortization(this.loanData, events);
			const current = toResult(paydown, schedule, this.endIso, applied);
			const scheduledDates = new Set(current.rows.filter((row) => !row.extra).map((row) => row.date));
			let date = overlay.rate.date > this.startIso ? overlay.rate.date : addDays(this.startIso, 1);
			while (scheduledDates.has(date) || taken.has(date)) date = addDays(date, 1);
			taken.add(date);
			rateDates.push(date);
			const event = {
				date: toEngineDate(date),
				rate: overlay.rate.rate,
				event_order: order++
			};
			const prior = [...current.rows].reverse().find((row) => row.date < date);
			const principal = prior ? prior.remaining : this.loanData.principal;
			if (overlay.rate.keepInstallment) {
				const installment = regularAfter(current, date);
				if (installment) event.recurring_amount = installment.installment;
			} else if (principal > 1) event.recurring_amount = this.recurringFor(principal, overlay.rate.rate, date, current.payoffDate);
			events.push(event);
		}
		const { paydown, schedule } = calculateAmortization(this.loanData, events);
		return {
			...toResult(paydown, schedule, this.endIso, applied),
			rateDate: rateDates[rateDates.length - 1],
			...rateDates.length && { rateDates }
		};
	}
	/** Recurring amount that repays `principal` from `date` until `untilIso`. */
	recurringFor(principal, rate, date, untilIso) {
		const from = toEngineDate(date);
		const until = toEngineDate(untilIso > date ? untilIso : this.endIso);
		return this.methodAt(date) === "equal_principal" ? calculateLinearPrincipal(principal, from, until) : calculateAnnuity(principal, rate, from, until);
	}
	/**
	* One extra payment. reduce_term keeps the installment (the engine's default);
	* reduce_installment recalculates it so the loan still ends on its current payoff date.
	*/
	runExtra(payment, strategy, input = {}) {
		return this.applyExtra(payment, strategy, input).result;
	}
	/** runExtra plus the input that reproduces it, so later events can build on it. */
	applyExtra(payment, strategy, input) {
		const withPayment = {
			...input,
			payments: [...input.payments || [], payment]
		};
		const first = this.run(withPayment);
		if (strategy === "reduce_term") return {
			result: first,
			input: withPayment
		};
		const date = first.applied[first.applied.length - 1];
		const row = first.rows.find((r) => r.hypothetical && r.date === date);
		if (!row || row.remaining <= 1) return {
			result: first,
			input: withPayment
		};
		const prior = this.inputUntil(input, date);
		const current = Boolean(prior.payments?.length || prior.rateChange || prior.rateChanges?.length || prior.recurringAmounts?.length || prior.excludeItem) ? this.run(prior) : this.baseline(input.includePlanned !== false);
		const amount = this.recurringFor(row.remaining, row.rate, date, current.payoffDate);
		const next = {
			...withPayment,
			recurringAmounts: [...input.recurringAmounts || [], {
				date,
				amount
			}]
		};
		return {
			result: this.run(next),
			input: next
		};
	}
	inputUntil(input, date) {
		return {
			...input,
			payments: input.payments?.filter((p) => p.date <= date),
			recurringAmounts: input.recurringAmounts?.filter((r) => r.date <= date),
			rateChanges: input.rateChanges?.filter((r) => r.date <= date),
			rateChange: input.rateChange && input.rateChange.date <= date ? input.rateChange : void 0
		};
	}
	/**
	* Several future extras and/or rate changes, applied in date order on one schedule.
	* Each extra's strategy is resolved before later events see the new remaining/installment.
	*/
	runSequence(events) {
		let input = {};
		const steps = [];
		const sorted = [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
		const snapshot = (result, event, extra = {}) => {
			const at = extra.appliedOn || result.rateDate || event.date;
			const row = [...result.rows].reverse().find((r) => r.date <= at);
			const next = regularAfter(result, at);
			return {
				type: event.type,
				date: event.date,
				remaining: row ? row.remaining : this.loanData.principal,
				nextInstallment: next ? next.installment : null,
				payoffDate: result.payoffDate,
				futureInterest: result.futureInterest,
				...extra
			};
		};
		for (const event of sorted) {
			if (event.type === "extra_payment") {
				const amount = event.amount || 0;
				if (!(amount > 0)) continue;
				const strategy = event.strategy || "reduce_term";
				const payment = {
					date: event.date,
					amount
				};
				const applied = this.applyExtra(payment, strategy, input);
				const result = applied.result;
				input = applied.input;
				const appliedOn = result.applied[result.applied.length - 1];
				steps.push(snapshot(result, event, {
					amount,
					strategy,
					appliedOn
				}));
				continue;
			}
			if (event.type === "rate_change" && event.rate != null) {
				const change = {
					date: event.date,
					rate: event.rate,
					keepInstallment: event.keepInstallment
				};
				input = {
					...input,
					rateChanges: [...input.rateChanges || [], change]
				};
				const result = this.run(input);
				steps.push(snapshot(result, event, {
					rate: event.rate,
					keepInstallment: Boolean(event.keepInstallment),
					appliedOn: result.rateDate || event.date
				}));
				continue;
			}
			if (event.type === "recurring_extra") {
				const amount = event.amount || 0;
				if (!(amount > 0)) continue;
				const everyMonths = Math.min(24, Math.max(1, Math.floor(event.everyMonths || 1)));
				const extras = this.run(input).rows.filter((row) => !row.paid && !row.extra && row.date >= event.date && (!event.until || row.date <= event.until)).filter((_, index) => index % everyMonths === 0).map((row) => ({
					date: row.date,
					amount
				}));
				if (!extras.length) continue;
				input = {
					...input,
					payments: [...input.payments || [], ...extras]
				};
				const result = this.run(input);
				const ownDates = new Set(result.applied.slice(-extras.length));
				steps.push(snapshot(result, event, {
					amount,
					extraPaymentsMade: result.rows.filter((row) => row.hypothetical && ownDates.has(row.date)).length,
					appliedOn: result.applied[result.applied.length - extras.length] || extras[0].date
				}));
			}
		}
		return {
			result: this.run(input),
			steps
		};
	}
};
var simulators = /* @__PURE__ */ new WeakMap();
function getLoanSimulator(source) {
	if (simulators.has(source)) return simulators.get(source);
	const loanData = buildLoanDataFromApiLoan(source.loan);
	const simulator = loanData ? new LoanSimulator(source, loanData) : null;
	simulators.set(source, simulator);
	return simulator;
}
// src/ai/loans.ts
init_utils();
init_data();
var cleanName = (value) => value.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
var isoDate = (value) => (value || "").slice(0, 10);
var methodLabel = (value) => value === "equal_principal" ? "equal_principal" : "annuity";
var amount = (value) => {
	const n = parseFloat(String(value ?? "0"));
	return Number.isFinite(n) ? n : 0;
};
var isScheduleRow = (row) => !("type" in row && row.type === "annual_summary");
var cell$1 = (value) => value == null || value === "" ? "-" : value;
function buildLoanContext(loans, paymentEntries, shareDescriptions) {
	const list = loans || [];
	const entries = paymentEntries || [];
	const payments = [];
	const snapshots = [];
	const sources = /* @__PURE__ */ new Map();
	for (const loan of list) {
		const name = cleanName(loan.title || "Loan");
		const status = getLoanStatus(loan.fls);
		const items = entries.find((entry) => entry.loanId === loan.id)?.data || [];
		sources.set(loan.id, {
			loan,
			items
		});
		let paidInstallments = 0;
		let paidFees = 0;
		for (const item of items) {
			const simulated = Number(item.fisp ?? 0) !== 0;
			const installment = amount(item.fpi);
			const fee = amount(item.fpsf);
			const rate = item.fr != null && item.fr !== "" ? round(amount(item.fr), 4) : null;
			const newPrincipal = item.fnp != null && item.fnp !== "" ? round(amount(item.fnp)) : null;
			const recurring = item.fnra != null && item.fnra !== "" ? round(amount(item.fnra)) : null;
			const method = item.fpm === "equal_principal" || item.fpm === "equal_installment" ? item.fpm : "";
			const isChange = rate != null || newPrincipal != null || recurring != null || method !== "";
			const isMoney = installment > 0 || fee > 0;
			if (simulated && !isChange) continue;
			if (!isMoney && !isChange) continue;
			if (!simulated) {
				paidInstallments += installment;
				paidFees += fee;
			}
			const date = isoDate(item.fdt);
			if (date.length !== 10) continue;
			payments.push({
				loanId: loan.id,
				loan: name,
				date,
				installment: round(installment),
				fee: round(fee),
				rate,
				newPrincipal,
				recurring,
				method,
				extra: isEarlyPaymentFromApiItem(item),
				simulated,
				note: shareDescriptions ? cleanName(item.title || "") : ""
			});
		}
		const snapshot = {
			id: loan.id,
			name,
			search: normalizeText(name),
			status,
			start: isoDate(loan.sdt),
			end: isoDate(loan.edt),
			principal: round(amount(loan.fp)),
			rate: round(amount(loan.fr), 4),
			currentRate: round(amount(loan.fr), 4),
			method: methodLabel(loan.fpm),
			paymentDay: loan.frpd == null || loan.frpd === "" ? "" : String(loan.frpd),
			initialFee: round(amount(loan.fif)),
			firstPayment: isoDate(loan.pdt),
			paid: round(paidInstallments + paidFees),
			remainingPrincipal: 0,
			interestPaid: 0,
			unpaidInterest: 0,
			fees: round(paidFees),
			progress: status === "completed" ? 100 : 0,
			nextDate: "",
			nextInstallment: 0,
			interestSaved: 0,
			projectedEnd: "",
			monthsAheadOfContract: 0,
			upcoming: []
		};
		if (status === "active") try {
			const loanData = buildLoanDataFromApiLoan(loan);
			if (loanData) {
				const { paydown, schedule } = calculateAmortization(loanData, buildEventsFromApiPayments(items));
				const total = (paydown.sum_of_installments ?? 0) + (paydown.remaining_principal ?? 0) + (paydown.unpaid_interest ?? 0);
				snapshot.remainingPrincipal = round(paydown.remaining_principal_after_paid ?? paydown.remaining_principal ?? 0);
				snapshot.interestPaid = round(paydown.interest_paid ?? 0);
				snapshot.unpaidInterest = round(futureInterestOf(schedule));
				snapshot.progress = total > 0 ? round(Math.min(100, paidInstallments / total * 100), 1) : 0;
				const effective = getEffectiveRateFromSchedule(schedule);
				if (effective != null) snapshot.currentRate = round(effective, 4);
				const next = getNextRegularPayment(schedule);
				if (next) {
					snapshot.nextDate = scheduleDateToFormDate(next.date);
					snapshot.nextInstallment = round(next.installment);
				}
				snapshot.upcoming = schedule.filter((row) => isScheduleRow(row) && row.was_payed !== true).slice(0, 6).map((row) => ({
					date: row.date ? scheduleDateToFormDate(String(row.date)) : "",
					installment: cell$1(row.installment),
					principal: cell$1(row.reduction),
					interest: cell$1(row.interest),
					remaining: cell$1(row.principal)
				}));
				const saved = calculateInterestSavings(loan, items);
				snapshot.interestSaved = Number.isFinite(saved) ? round(saved) : 0;
				if (snapshot.end) {
					snapshot.projectedEnd = payoffDateOf(schedule, snapshot.end);
					snapshot.monthsAheadOfContract = Math.max(0, monthsBetween(snapshot.projectedEnd, snapshot.end));
				}
			}
		} catch {
			snapshot.progress = 0;
		}
		snapshots.push(snapshot);
	}
	payments.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
	return {
		snapshots,
		payments,
		sources,
		summary: formatLoansSummary(snapshots, payments)
	};
}
var whole$1 = (value) => Math.round(value);
var eventCell = (value) => value > 0 ? String(whole$1(value)) : "-";
var LOAN_EVENT_COLUMNS = "date|loan|installment|fee|rate%|new principal|new recurring|method|extra|planned|note";
var formatLoanEvent = (event) => [
	event.date,
	event.loan,
	eventCell(event.installment),
	eventCell(event.fee),
	event.rate == null ? "-" : String(event.rate),
	event.newPrincipal == null ? "-" : String(whole$1(event.newPrincipal)),
	event.recurring == null ? "-" : String(whole$1(event.recurring)),
	event.method || "-",
	event.extra ? "extra" : "-",
	event.simulated ? "planned" : "-",
	event.note || "-"
].join("|");
/** Keep every rate, principal, installment and method change. Drop only the oldest plain payments if the log is huge. */
var eventsForSummary = (payments) => {
	const chronological = [...payments].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
	const limit = 400;
	if (chronological.length <= limit) return chronological;
	const isChange = (event) => event.rate != null || event.newPrincipal != null || event.recurring != null || event.method !== "" || event.extra;
	const changes = chronological.filter(isChange);
	const room = Math.max(0, limit - changes.length);
	const recentPayments = chronological.filter((event) => !isChange(event)).slice(-room);
	const kept = /* @__PURE__ */ new Set([...changes, ...recentPayments]);
	return chronological.filter((event) => kept.has(event));
};
function formatLoansSummary(snapshots, payments = []) {
	if (!snapshots.length) return "";
	const remaining = snapshots.reduce((sum, loan) => sum + loan.remainingPrincipal, 0);
	const next = snapshots.reduce((sum, loan) => sum + loan.nextInstallment, 0);
	const events = eventsForSummary(payments);
	const lines = [
		`LOANS ${snapshots.length} | remaining principal ${whole$1(remaining)} | next installments ${whole$1(next)}`,
		"loan|status|start|end|projected payoff|principal|initial rate%|current rate%|method|payment day|initial fee|first payment|paid|remaining principal|interest paid|unpaid interest|next date|next installment|progress%",
		...snapshots.map((loan) => `${loan.name}|${loan.status}|${loan.start}|${loan.end}|${loan.projectedEnd || "-"}|${whole$1(loan.principal)}|${loan.rate}|${loan.currentRate}|${loan.method}|${loan.paymentDay || "-"}|${whole$1(loan.initialFee)}|${loan.firstPayment || "-"}|${whole$1(loan.paid)}|${whole$1(loan.remainingPrincipal)}|${whole$1(loan.interestPaid)}|${whole$1(loan.unpaidInterest)}|${loan.nextDate || "-"}|${whole$1(loan.nextInstallment)}|${loan.progress}`)
	];
	if (events.length) lines.push("", `LOAN EVENTS ${events.length}${events.length < payments.length ? ` of ${payments.length}` : ""} | ${LOAN_EVENT_COLUMNS}`, "A value other than - is a change on that date. planned = not yet an actual payment. extra = payment before the schedule.", ...events.map(formatLoanEvent));
	return lines.join("\n");
}
function findLoans(snapshots, query) {
	const needle = normalizeText(query || "");
	if (!needle) {
		if (snapshots.length === 1) return { loans: snapshots };
		return {
			loans: [],
			error: `Name the loan. Available: ${snapshots.map((loan) => loan.name).join(", ") || "none"}`
		};
	}
	const exact = snapshots.filter((loan) => loan.id === query || loan.search === needle);
	const matches = exact.length ? exact : snapshots.filter((loan) => {
		if (!loan.search || !needle) return false;
		if (loan.search.includes(needle)) return true;
		return loan.search.length >= 4 && needle.includes(loan.search);
	});
	if (!matches.length) return {
		loans: [],
		error: `No loan matches "${query}". Available: ${snapshots.map((loan) => loan.name).join(", ") || "none"}`
	};
	if (matches.length > 1 && !exact.length) return {
		loans: matches,
		error: `Several loans match. Pick one: ${matches.map((loan) => loan.name).join(", ")}`
	};
	return { loans: matches };
}
// src/ai/tools/budgetTools.ts
init_model$4();
init_constants();
init_model();
init_data();
init_expenseTools();
var WINDOW_VALUES = /* @__PURE__ */ new Set([
	"1",
	"3",
	"6",
	"12",
	"all"
]);
var parseWindow = (value, fallback) => {
	if (value === "all" || value === 1 || value === 3 || value === 6 || value === 12) return value;
	if (typeof value === "string" && WINDOW_VALUES.has(value)) return value === "all" ? "all" : Number(value);
	return fallback;
};
var parseMonth = (value) => {
	const month = String(value || localToday().slice(0, 7)).slice(0, 7);
	if (!/^\d{4}-\d{2}$/.test(month)) return { error: "month must be YYYY-MM" };
	return month;
};
var clampLimit$3 = (value, fallback, max) => {
	const n = Math.floor(Number(value));
	return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};
var shiftMonth$1 = (month, delta) => {
	const [y, m] = month.split("-").map(Number);
	const d = new Date(y, m - 1 + delta, 1);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
var median = (values) => {
	if (!values.length) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
var resolveBaseline = (ctx, args) => {
	const monthOrError = parseMonth(args.month);
	if (typeof monthOrError !== "string") return monthOrError;
	const complete = countCompleteExpenseMonths(ctx.items, monthOrError);
	const { options, defaultWindow } = budgetChoices(complete);
	if (!options.length) return {
		error: "Not enough completed months to build budgets. Budgets unlock after at least one full month of expenses.",
		month: monthOrError,
		completeMonths: complete
	};
	const requested = parseWindow(args.window, defaultWindow);
	const window = options.includes(requested) ? requested : defaultWindow;
	const baseline = buildBudgetBaseline(ctx.items, monthOrError, window);
	if (!baseline) return {
		error: "No budget baseline for this month and window.",
		month: monthOrError,
		window,
		completeMonths: complete
	};
	const today = localToday();
	const pace = monthPaceForView(monthOrError, today);
	const rings = buildBudgets(baseline);
	const summary = summarizeBudgets(rings);
	return {
		month: monthOrError,
		monthLabel: monthKeyLabel(monthOrError),
		window,
		baselineMonths: baseline.months,
		pace: round(pace, 3),
		isCurrentMonth: today.slice(0, 7) === monthOrError,
		rings,
		summary,
		unbudgeted: baseline.unbudgeted,
		availableWindows: options
	};
};
/** Same figures as the Budgets rings on Home: spent vs average budget per category. */
var getBudgetStatus = (ctx, args) => {
	const resolved = resolveBaseline(ctx, args);
	if ("error" in resolved) return resolved;
	const { month, monthLabel, window, baselineMonths, pace, isCurrentMonth, rings, summary, unbudgeted, availableWindows } = resolved;
	const cats = Array.isArray(args.categories) ? new Set(args.categories.map(String)) : null;
	const filtered = cats ? rings.filter((ring) => cats.has(ring.id)) : rings;
	return {
		month: monthLabel,
		monthKey: month,
		window,
		baselineMonths: baselineMonths.join(", "),
		availableWindows: availableWindows.join(", "),
		pace,
		isCurrentMonth,
		overall: {
			spent: summary.spent,
			budget: summary.budget,
			left: round(summary.budget - summary.spent),
			ratio: round(summary.ratio, 3),
			status: budgetStatus(summary.ratio, pace),
			overCategories: summary.over
		},
		categoriesColumns: "category|spent|budget|left|ratio|status",
		categories: filtered.map((ring) => {
			const status = budgetStatus(ring.ratio, pace);
			return `${ring.label}|${ring.spent}|${ring.budget}|${ring.left}|${round(ring.ratio, 3)}|${status}`;
		}).join("\n"),
		unbudgetedColumns: "category|spent",
		unbudgeted: unbudgeted.filter((row) => !cats || cats.has(row.id)).map((row) => `${row.label}|${row.spent}`).join("\n"),
		note: "budget = average spend in the baseline months (same as Home budgets). status: ok / ahead (faster than pace) / over."
	};
};
/** Ranked overspend / headroom vs budget, with optional end-of-month projection. */
var compareBudgetVsSpend = (ctx, args) => {
	const resolved = resolveBaseline(ctx, args);
	if ("error" in resolved) return resolved;
	const { month, monthLabel, window, baselineMonths, pace, isCurrentMonth, rings, summary } = resolved;
	const cats = Array.isArray(args.categories) ? new Set(args.categories.map(String)) : null;
	const filtered = cats ? rings.filter((ring) => cats.has(ring.id)) : rings;
	const over = filtered.filter((ring) => ring.ratio > 1.001).sort((a, b) => b.spent - b.budget - (a.spent - a.budget));
	const under = filtered.filter((ring) => ring.left > 0).sort((a, b) => b.left - a.left);
	const result = {
		month: monthLabel,
		monthKey: month,
		window,
		baselineMonths: baselineMonths.join(", "),
		pace,
		isCurrentMonth,
		totalSpent: summary.spent,
		totalBudget: summary.budget,
		totalLeft: round(summary.budget - summary.spent),
		totalOverspend: round(over.reduce((sum, ring) => sum + Math.max(0, ring.spent - ring.budget), 0)),
		overColumns: "category|spent|budget|over|ratio",
		over: over.map((ring) => `${ring.label}|${ring.spent}|${ring.budget}|${round(ring.spent - ring.budget)}|${round(ring.ratio, 3)}`).join("\n"),
		headroomColumns: "category|spent|budget|left|ratio",
		headroom: under.slice(0, clampLimit$3(args.limit, 20, 60)).map((ring) => `${ring.label}|${ring.spent}|${ring.budget}|${ring.left}|${round(ring.ratio, 3)}`).join("\n")
	};
	if (isCurrentMonth && pace > 0) {
		const bust = filtered.map((ring) => {
			const endSpend = round(ring.spent / pace);
			return {
				label: ring.label,
				spent: ring.spent,
				budget: ring.budget,
				projected: endSpend,
				projectedOver: round(Math.max(0, endSpend - ring.budget))
			};
		}).filter((row) => row.projected > row.budget * 1.001).sort((a, b) => b.projectedOver - a.projectedOver);
		result.projectionNote = "Linear projection to month end from days elapsed so far (same pace idea as Home).";
		result.projectedOverallSpent = round(summary.spent / pace);
		result.projectedOverallLeft = round(summary.budget - summary.spent / pace);
		result.projectedOverColumns = "category|spentSoFar|budget|projectedMonth|projectedOver";
		result.projectedOver = bust.map((row) => `${row.label}|${row.spent}|${row.budget}|${row.projected}|${row.projectedOver}`).join("\n");
	}
	return result;
};
/** Deterministic category and transaction spend spikes vs recent history. */
var detectSpendSpikes = (ctx, args) => {
	const monthOrError = parseMonth(args.month);
	if (typeof monthOrError !== "string") return monthOrError;
	const lookback = clampLimit$3(args.lookbackMonths, 12, 36);
	const minRatio = typeof args.minRatio === "number" && args.minRatio > 1 ? args.minRatio : 1.5;
	const limit = clampLimit$3(args.limit, 10, 40);
	const lastMonth = shiftMonth$1(monthOrError, -1);
	const fromMonth = shiftMonth$1(monthOrError, -lookback);
	const expenses = ctx.items.filter((i) => i.kind === "expense");
	const current = expenses.filter((i) => i.month === monthOrError);
	const history = expenses.filter((i) => i.month >= fromMonth && i.month <= lastMonth);
	if (!current.length) return {
		month: monthKeyLabel(monthOrError),
		monthKey: monthOrError,
		spikes: 0,
		note: "No expenses in this month."
	};
	const historyMonths = [...new Set(history.map((i) => i.month))].sort();
	const monthCount = historyMonths.length || 1;
	const histByCat = /* @__PURE__ */ new Map();
	const histAmountsByCat = /* @__PURE__ */ new Map();
	for (const item of history) {
		histByCat.set(item.cat, (histByCat.get(item.cat) || 0) + item.amount);
		const list = histAmountsByCat.get(item.cat) || [];
		list.push(item.amount);
		histAmountsByCat.set(item.cat, list);
	}
	const currentByCat = /* @__PURE__ */ new Map();
	for (const item of current) currentByCat.set(item.cat, (currentByCat.get(item.cat) || 0) + item.amount);
	const categorySpikes = [...currentByCat.entries()].map(([cat, spent]) => {
		const avg = (histByCat.get(cat) || 0) / monthCount;
		const ratio = avg > 0 ? spent / avg : 0;
		return {
			cat,
			label: categoryLabel(cat) || "Uncategorized",
			spent: round(spent),
			avg: round(avg),
			ratio: round(ratio, 2),
			over: round(Math.max(0, spent - avg))
		};
	}).filter((row) => row.avg > 0 && row.ratio >= minRatio && row.spent >= 50 && (categoryLabel(row.cat) || row.cat === "0" || row.cat === "")).sort((a, b) => b.ratio - a.ratio || b.over - a.over).slice(0, limit);
	const transactionSpikes = current.map((item) => {
		const historyAmounts = histAmountsByCat.get(item.cat) || [];
		const typical = median(historyAmounts);
		return {
			item,
			typical,
			max: historyAmounts.length ? Math.max(...historyAmounts) : 0,
			ratio: typical > 0 ? item.amount / typical : 0,
			historyCount: historyAmounts.length
		};
	}).filter((row) => row.historyCount >= 5 && row.typical > 0 && row.ratio >= Math.max(minRatio, 2.5) && row.item.amount >= row.max * .75).sort((a, b) => b.ratio - a.ratio).slice(0, limit);
	const histMonthTotals = historyMonths.map((m) => sumAmounts(history.filter((i) => i.month === m)));
	const avgMonth = histMonthTotals.length ? histMonthTotals.reduce((a, b) => a + b, 0) / histMonthTotals.length : 0;
	const monthSpent = sumAmounts(current);
	const monthRatio = avgMonth > 0 ? monthSpent / avgMonth : 0;
	return {
		month: monthKeyLabel(monthOrError),
		monthKey: monthOrError,
		lookbackMonths: lookback,
		baselineMonths: historyMonths.length,
		minRatio,
		monthTotal: monthSpent,
		avgMonthTotal: round(avgMonth),
		monthVsAvgRatio: avgMonth > 0 ? round(monthRatio, 2) : null,
		monthSpike: avgMonth > 0 && monthRatio >= minRatio,
		categorySpikesColumns: "category|spent|avgPrevMonths|ratio|overAvg",
		categorySpikes: categorySpikes.map((row) => `${row.label}|${row.spent}|${row.avg}|${row.ratio}|${row.over}`).join("\n"),
		transactionSpikesColumns: "date|amount|category|median|ratio|description",
		transactionSpikes: transactionSpikes.map(({ item, typical, ratio }) => {
			const label = categoryLabel(item.cat) || "Uncategorized";
			const desc = visibleDescription(item.desc, ctx.shareDescriptions);
			return `${item.date}|${round(item.amount)}|${label}|${round(typical)}|${round(ratio, 2)}|${desc}`;
		}).join("\n"),
		note: "Spikes are deterministic: category total vs average of prior months, and single expenses vs category median."
	};
};
/** Monthly savings rate (income - expenses) / income over a range. */
var getSavingsRateTrend = (ctx, args) => {
	const defaultTo = localToday().slice(0, 7);
	const monthsBack = clampLimit$3(args.months, 12, 36);
	const to = String(args.to || defaultTo).slice(0, 7);
	const from = String(args.from || shiftMonth$1(to, -(monthsBack - 1))).slice(0, 7);
	if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to)) return { error: "from and to must be YYYY-MM" };
	if (from > to) return { error: "from must be <= to" };
	const keys = [];
	for (let m = from; m <= to; m = shiftMonth$1(m, 1)) {
		keys.push(m);
		if (keys.length > 48) break;
	}
	const rows = keys.map((month) => {
		const inMonth = ctx.items.filter((i) => i.month === month);
		const income = sumAmounts(inMonth.filter((i) => i.kind === "income"));
		const spent = sumAmounts(inMonth.filter((i) => i.kind === "expense"));
		const saved = round(income - spent);
		const rate = income > 0 ? round(saved / income * 100, 1) : null;
		const [y, mo] = month.split("-").map(Number);
		return {
			month,
			label: `${monthNames[mo - 1]} ${y}`,
			income,
			spent,
			saved,
			rate
		};
	});
	const withIncome = rows.filter((row) => row.rate !== null);
	const rates = withIncome.map((row) => row.rate);
	const avgRate = rates.length ? round(rates.reduce((a, b) => a + b, 0) / rates.length, 1) : null;
	const half = Math.floor(withIncome.length / 2);
	const earlier = withIncome.slice(0, half);
	const later = withIncome.slice(half);
	const avg = (list) => list.length ? round(list.reduce((sum, row) => sum + row.rate, 0) / list.length, 1) : null;
	const earlierAvg = avg(earlier);
	const laterAvg = avg(later);
	let direction = "n/a";
	if (earlierAvg !== null && laterAvg !== null) {
		const delta = laterAvg - earlierAvg;
		direction = Math.abs(delta) < 1 ? "flat" : delta > 0 ? "improving" : "worsening";
	}
	const best = withIncome.slice().sort((a, b) => b.rate - a.rate)[0];
	const worst = withIncome.slice().sort((a, b) => a.rate - b.rate)[0];
	return {
		from,
		to,
		months: rows.length,
		monthsWithIncome: withIncome.length,
		averageSavingsRatePercent: avgRate,
		earlierHalfAvgPercent: earlierAvg,
		laterHalfAvgPercent: laterAvg,
		direction,
		bestMonth: best ? `${best.label}|${best.rate}%|saved ${best.saved}` : null,
		worstMonth: worst ? `${worst.label}|${worst.rate}%|saved ${worst.saved}` : null,
		columns: "month|income|spent|saved|savingsRate%",
		rows: rows.map((row) => `${row.label}|${row.income}|${row.spent}|${row.saved}|${row.rate === null ? "n/a" : row.rate}`).join("\n"),
		note: "savingsRate% = (income - expenses) / income * 100. Months with no income show n/a."
	};
};
var categoryArg = (value) => resolveCategoryArg(value) || { error: `Unknown category "${String(value ?? "").slice(0, 40)}". Use an id or name from CATEGORIES.` };
/** Totals, tags, budget and family status of one expense category. */
var getCategoryDetails = (ctx, args) => {
	const id = categoryArg(args.category);
	if (typeof id !== "string") return id;
	const month = localToday().slice(0, 7);
	const items = ctx.items.filter((i) => i.kind === "expense" && i.cat === id);
	const complete = [...new Set(ctx.items.filter((i) => i.kind === "expense" && i.month < month).map((i) => i.month))].sort().slice(-12);
	const recent = new Set(complete);
	const recentTotal = sumAmounts(items.filter((i) => recent.has(i.month)));
	const byYear = /* @__PURE__ */ new Map();
	for (const i of items) {
		const year = i.date.slice(0, 4);
		byYear.set(year, (byYear.get(year) || 0) + i.amount);
	}
	const resolved = resolveBaseline(ctx, {});
	const ring = "error" in resolved ? void 0 : resolved.rings.find((r) => r.id === id);
	const { family } = ctx;
	const shared = !!family?.sharedCategoryIds.includes(id);
	const goal = shared ? family?.goals.find((g) => g.category_id === id) : void 0;
	return {
		categoryId: id,
		category: categoryLabel(id),
		total: sumAmounts(items),
		count: items.length,
		firstDate: items[items.length - 1]?.date ?? null,
		lastDate: items[0]?.date ?? null,
		currentMonthSpent: sumAmounts(items.filter((i) => i.month === month)),
		averageMonths: complete.length,
		monthlyAverage: complete.length ? round(recentTotal / complete.length) : null,
		yearColumns: "year|total",
		years: [...byYear.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, total]) => `${year}|${round(total)}`).join("\n"),
		tags: tagsForCategory(id),
		budget: ring && !("error" in resolved) ? {
			budget: ring.budget,
			left: ring.left,
			status: budgetStatus(ring.ratio, resolved.pace),
			window: resolved.window
		} : null,
		family: family ? {
			shared,
			monthlyLimit: goal ? Number(goal.monthly_limit) || null : null
		} : null,
		note: "Totals are the user's own spend. monthlyAverage covers the last completed months with expenses (max 12). budget is calculated from past averages; family.monthlyLimit is the limit set for the household."
	};
};
/** Budgets of past months, rebuilt from the months before each one. */
var getCategoryBudgetHistory = (ctx, args) => {
	const to = parseMonth(args.to);
	if (typeof to !== "string") return to;
	let id = "";
	if (args.category) {
		const found = categoryArg(args.category);
		if (typeof found !== "string") return found;
		id = found;
	}
	const count = clampLimit$3(args.months, 12, 36);
	const rows = [];
	let overCount = 0;
	let firstBudget = null;
	let lastBudget = null;
	for (let i = count - 1; i >= 0; i--) {
		const month = shiftMonth$1(to, -i);
		const resolved = resolveBaseline(ctx, {
			month,
			window: args.window
		});
		if ("error" in resolved) continue;
		const ring = id ? resolved.rings.find((r) => r.id === id) : void 0;
		if (id && !ring) continue;
		const { spent, budget, ratio } = ring ?? resolved.summary;
		const status = budgetStatus(ratio, resolved.pace);
		if (status === "over") overCount += 1;
		firstBudget ??= budget;
		lastBudget = budget;
		rows.push(`${month}|${budget}|${spent}|${round(budget - spent)}|${status}|${resolved.window}`);
	}
	if (!rows.length) return { error: "No budget can be calculated for these months: there is not enough earlier spending." };
	return {
		category: id ? categoryLabel(id) : "all budgeted categories",
		months: rows.length,
		monthsOverBudget: overCount,
		firstBudget,
		lastBudget,
		budgetChange: round((lastBudget ?? 0) - (firstBudget ?? 0)),
		columns: "month|budget|spent|left|status|window",
		rows: rows.join("\n"),
		note: "Budgets are recalculated for each month from the months before it (window = number of months averaged); they are not limits the user set. Spending in categories without a budget is left out. Months without enough earlier data are skipped. Old family limits are not kept."
	};
};
var budgetToolDeclarations = [
	{
		name: "get_category_details",
		description: "Profile of one expense category: all-time and yearly totals, monthly average, current month, tags, calculated budget, and whether it is shared with the family and has a family limit.",
		parameters: {
			type: "object",
			properties: { category: {
				type: "string",
				description: "Category id or name from CATEGORIES."
			} },
			required: ["category"]
		}
	},
	{
		name: "get_category_budget_history",
		description: "How the calculated monthly budget and the spend against it changed over time, for one category or overall. For a single month use get_budget_status.",
		parameters: {
			type: "object",
			properties: {
				category: {
					type: "string",
					description: "Category id or name. Omit for the overall budget."
				},
				to: {
					type: "string",
					description: "Last month YYYY-MM. Default current month."
				},
				months: {
					type: "integer",
					description: "How many months, default 12, max 36."
				},
				window: {
					type: "string",
					enum: [
						"1",
						"3",
						"6",
						"12",
						"all"
					],
					description: "Baseline window. Default picks a sensible window for each month."
				}
			}
		}
	},
	{
		name: "get_budget_status",
		description: "Home-style monthly budgets: spent vs average budget per category, remaining, and ok/ahead/over status vs month pace. Prefer this for \"am I on budget\" questions.",
		parameters: {
			type: "object",
			properties: {
				month: {
					type: "string",
					description: "YYYY-MM. Default current month."
				},
				window: {
					type: "string",
					enum: [
						"1",
						"3",
						"6",
						"12",
						"all"
					],
					description: "Baseline window in completed months (same as Home). Default picks a sensible window."
				},
				categories: {
					type: "array",
					items: { type: "string" },
					description: "Optional category ids to include."
				}
			}
		}
	},
	{
		name: "compare_budget_vs_spend",
		description: "Ranked overspend and remaining headroom vs budget for a month. For the current month also projects end-of-month overspend at current pace.",
		parameters: {
			type: "object",
			properties: {
				month: {
					type: "string",
					description: "YYYY-MM. Default current month."
				},
				window: {
					type: "string",
					enum: [
						"1",
						"3",
						"6",
						"12",
						"all"
					],
					description: "Baseline window. Default picks a sensible window."
				},
				categories: {
					type: "array",
					items: { type: "string" },
					description: "Optional category ids to include."
				},
				limit: {
					type: "integer",
					description: "Max headroom rows, default 20."
				}
			}
		}
	},
	{
		name: "detect_spend_spikes",
		description: "Deterministic spend anomalies: categories well above their recent monthly average, and single expenses far above the category median. Prefer this over guessing from DATA SUMMARY.",
		parameters: {
			type: "object",
			properties: {
				month: {
					type: "string",
					description: "YYYY-MM to inspect. Default current month."
				},
				lookbackMonths: {
					type: "integer",
					description: "Prior months used as baseline, default 12."
				},
				minRatio: {
					type: "number",
					description: "Minimum multiple of average to count as a spike, default 1.5."
				},
				limit: {
					type: "integer",
					description: "Max spikes per list, default 10."
				}
			}
		}
	},
	{
		name: "get_savings_rate_trend",
		description: "Month-by-month savings rate ((income - expenses) / income), averages, and whether the rate is improving or worsening. Prefer this for savings / \"where does the money go\" trend questions.",
		parameters: {
			type: "object",
			properties: {
				from: {
					type: "string",
					description: "Start month YYYY-MM."
				},
				to: {
					type: "string",
					description: "End month YYYY-MM. Default current."
				},
				months: {
					type: "integer",
					description: "If from is omitted, how many months back from to (default 12)."
				}
			}
		}
	}
];
var budgetToolExecutors = {
	get_category_details: getCategoryDetails,
	get_category_budget_history: getCategoryBudgetHistory,
	get_budget_status: getBudgetStatus,
	compare_budget_vs_spend: compareBudgetVsSpend,
	detect_spend_spikes: detectSpendSpikes,
	get_savings_rate_trend: getSavingsRateTrend
};
var BUDGET_TOOL_LABELS = {
	get_category_details: "Reading the category",
	get_category_budget_history: "Reading the budget history",
	get_budget_status: "Checking budgets",
	compare_budget_vs_spend: "Comparing budget and spend",
	detect_spend_spikes: "Detecting spend spikes",
	get_savings_rate_trend: "Tracking savings rate"
};
// src/ai/tools/goalTools.ts
/**
* AI tools for the emergency fund / Goals feature (read-only).
*/
init_config();
init_data();
var MOVEMENT_COLUMNS = "month|amount|createdAt|sign";
/** Stable English labels for excluded cats (ids 2,4,11,13). */
var EXCLUDED_ID_ORDER = [
	"2",
	"4",
	"11",
	"13"
];
var clampLimit$2 = (value, fallback, max) => {
	const n = Math.floor(Number(value));
	return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};
/** Essential monthly average from AI items — same rules as Goals page. */
var averageEssentialSpendFromItems = (items, today = /* @__PURE__ */ new Date()) => {
	const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
	const byMonth = /* @__PURE__ */ new Map();
	for (const item of items) {
		if (item.kind !== "expense") continue;
		if (NON_ESSENTIAL_CATEGORY_IDS.has(String(item.cat ?? ""))) continue;
		if (!item.month || item.month >= current) continue;
		if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
		byMonth.set(item.month, (byMonth.get(item.month) || 0) + item.amount);
	}
	if (!byMonth.size) return 0;
	let total = 0;
	for (const value of byMonth.values()) total += value;
	return total / byMonth.size;
};
var excludedLabels = () => EXCLUDED_ID_ORDER.map((id) => categoryLabel(id)).filter(Boolean);
var ledgerTotals = (contributions) => {
	let deposits = 0;
	let withdrawals = 0;
	for (const entry of contributions) if (entry.amount > 0) deposits += entry.amount;
	else withdrawals += Math.abs(entry.amount);
	return {
		deposits,
		withdrawals
	};
};
var requireFund = (ctx) => {
	if (!ctx.goalsEnabled || !ctx.emergencyFund) return { error: "Emergency fund is disabled" };
	return ctx.emergencyFund;
};
var getEmergencyFund = (ctx, _args) => {
	const fund = requireFund(ctx);
	if ("error" in fund) return fund;
	const avgSpend = averageEssentialSpendFromItems(ctx.items);
	const target = resolveTarget(fund, avgSpend);
	const covered = monthsCovered(fund.balance, avgSpend);
	const ratio = progressRatio(fund.balance, target);
	const eta = monthsToGoal(fund.balance, target, fund.monthlyContribution);
	const left = Math.max(0, target - fund.balance);
	const { deposits, withdrawals } = ledgerTotals(fund.contributions ?? []);
	return {
		balance: round(fund.balance),
		targetMonths: fund.targetMonths,
		target: round(target),
		averageEssentialMonthlySpend: round(avgSpend),
		monthsCovered: round(covered, 1),
		progress: round(ratio, 4),
		left: round(left),
		etaMonths: eta == null ? null : round(eta, 1),
		plannedMonthlyContribution: fund.monthlyContribution == null ? null : round(fund.monthlyContribution),
		movementCount: fund.contributions?.length ?? 0,
		depositsTotal: round(deposits),
		withdrawalsTotal: round(withdrawals),
		excludedCategories: excludedLabels(),
		updatedAt: fund.updatedAt,
		asOf: localToday()
	};
};
var queryFundMovements = (ctx, args) => {
	const fund = requireFund(ctx);
	if ("error" in fund) return fund;
	const month = typeof args.month === "string" && /^\d{4}-\d{2}$/.test(args.month) ? args.month : null;
	const kind = args.kind === "deposit" || args.kind === "withdrawal" ? args.kind : "all";
	const limit = clampLimit$2(args.limit, AI_LIMITS.toolRowsDefault, AI_LIMITS.toolRowsMax);
	let rows = [...fund.contributions ?? []].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	if (month) rows = rows.filter((entry) => entry.month === month);
	if (kind === "deposit") rows = rows.filter((entry) => entry.amount > 0);
	if (kind === "withdrawal") rows = rows.filter((entry) => entry.amount < 0);
	const shown = rows.slice(0, limit);
	const total = rows.reduce((sum, entry) => sum + entry.amount, 0);
	return {
		matched: rows.length,
		total: round(total),
		shown: shown.length,
		truncated: rows.length > shown.length,
		columns: MOVEMENT_COLUMNS,
		rows: shown.map((entry) => {
			const sign = entry.amount < 0 ? "withdrawal" : "deposit";
			return `${entry.month}|${round(entry.amount)}|${entry.createdAt}|${sign}`;
		}).join("\n")
	};
};
var nextMonth = (month) => {
	const [y, m] = month.split("-").map(Number);
	return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
/** Month-end balances of the fund, rebuilt from its ledger. */
var getFinancialGoalsHistory = (ctx, args) => {
	const fund = requireFund(ctx);
	if ("error" in fund) return fund;
	const target = resolveTarget(fund, averageEssentialSpendFromItems(ctx.items));
	const entries = [...fund.contributions ?? []].sort((a, b) => a.month.localeCompare(b.month));
	const base = {
		goal: "emergency fund",
		balance: round(fund.balance),
		currentTarget: round(target),
		currentTargetMonths: fund.targetMonths
	};
	if (!entries.length) return {
		...base,
		months: 0,
		note: "The fund has no recorded movements, so there is no history."
	};
	const byMonth = /* @__PURE__ */ new Map();
	for (const entry of entries) byMonth.set(entry.month, [...byMonth.get(entry.month) || [], entry]);
	const current = localToday().slice(0, 7);
	const lastEntry = entries[entries.length - 1].month;
	const end = lastEntry > current ? lastEntry : current;
	const all = [];
	let balance = 0;
	for (let month = entries[0].month; month <= end; month = nextMonth(month)) {
		const { deposits, withdrawals } = ledgerTotals(byMonth.get(month) || []);
		const net = deposits - withdrawals;
		balance += net;
		all.push({
			month,
			net,
			row: `${month}|${round(deposits)}|${round(withdrawals)}|${round(net)}|${round(balance)}|${target > 0 ? round(balance / target * 100, 1) : "n/a"}`
		});
	}
	const limit = clampLimit$2(args.months, 24, 120);
	const recent = all.filter((m) => m.month <= current).slice(-6);
	const pace = recent.length ? recent.reduce((sum, m) => sum + m.net, 0) / recent.length : 0;
	const eta = monthsToGoal(fund.balance, target, pace);
	return {
		...base,
		firstMonth: entries[0].month,
		months: all.length,
		truncated: all.length > limit,
		averageNetRecentMonths: round(pace),
		recentMonths: recent.length,
		monthsToTargetAtRecentPace: eta == null ? null : round(eta, 1),
		columns: "month|deposits|withdrawals|net|balance|percentOfCurrentTarget",
		rows: all.slice(-limit).map((m) => m.row).join("\n"),
		note: "Balances are rebuilt from the recorded movements. Old targets are not kept: every percentage uses the target of today. When truncated, the latest months are shown."
	};
};
/** Short DATA SUMMARY block when Goals is enabled. */
var formatGoalsSummary = (fund, items) => {
	const avgSpend = averageEssentialSpendFromItems(items);
	const target = resolveTarget(fund, avgSpend);
	const covered = monthsCovered(fund.balance, avgSpend);
	const eta = monthsToGoal(fund.balance, target, fund.monthlyContribution);
	const movements = fund.contributions?.length ?? 0;
	const etaText = eta == null ? "unknown (set a planned monthly contribution)" : `${round(eta, 1)} mo`;
	return [
		"EMERGENCY FUND",
		`Balance ${round(fund.balance)}; target ${round(target)} (${fund.targetMonths} mo essential spend); months covered ${round(covered, 1)}; time to goal ${etaText}; planned contribution ${fund.monthlyContribution == null ? "none" : round(fund.monthlyContribution)}; ledger movements ${movements}.`,
		`Essential spend excludes: ${excludedLabels().join(", ") || "none"}.`,
		"For exact ledger rows or fund status details, call get_emergency_fund or query_fund_movements."
	].join("\n");
};
var goalToolDeclarations = [
	{
		name: "get_financial_goals_history",
		description: "How the emergency fund grew month by month: deposits, withdrawals, balance, percent of the current target, and the time to target at the recent real pace. For single movements use query_fund_movements.",
		parameters: {
			type: "object",
			properties: { months: {
				type: "integer",
				description: "Latest months to list, default 24, max 120."
			} }
		}
	},
	{
		name: "get_emergency_fund",
		description: "Emergency fund / Goals status: current balance, target, months covered, progress, time-to-goal, planned contribution, and deposit/withdrawal totals. Prefer this for \"how much have I saved\" or fund overview questions.",
		parameters: {
			type: "object",
			properties: {}
		}
	},
	{
		name: "query_fund_movements",
		description: "Emergency fund ledger entries (deposits and withdrawals), newest first. Optional month and kind filters.",
		parameters: {
			type: "object",
			properties: {
				month: {
					type: "string",
					description: "YYYY-MM. Omit for all months."
				},
				kind: {
					type: "string",
					enum: [
						"all",
						"deposit",
						"withdrawal"
					],
					description: "Default all."
				},
				limit: {
					type: "integer",
					description: "Max rows, default 50."
				}
			}
		}
	}
];
var goalToolExecutors = {
	get_financial_goals_history: getFinancialGoalsHistory,
	get_emergency_fund: getEmergencyFund,
	query_fund_movements: queryFundMovements
};
var GOAL_TOOL_LABELS = {
	get_financial_goals_history: "Reading the goal history",
	get_emergency_fund: "Checking the emergency fund",
	query_fund_movements: "Looking up fund movements"
};
// src/ai/tools/insightTools.ts
init_utils();
init_config();
init_data();
init_expenseTools();
var DAY_MS$1 = 864e5;
var shiftDays$1 = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS$1).toISOString().slice(0, 10);
var daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS$1);
var daysInMonth = (month) => {
	const [y, m] = month.split("-").map(Number);
	return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
/** First day of the 12-month window that ends with the current month. */
var yearAgoStart = () => `${shiftMonth$1(localToday().slice(0, 7), -11)}-01`;
var mean = (values) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
var changePct = (before, after) => before > 0 ? `${round((after - before) / before * 100, 1)}%` : "n/a";
var cell = (text) => text.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
var categoryName = (item) => item.kind === "income" ? "income" : categoryLabel(item.cat) || "Uncategorized";
/** Places people buy from repeatedly; never a subscription. */
var SHOPS = [
	"kaufland",
	"linella",
	"nr 1",
	"nr1",
	"lidl",
	"fourchette",
	"fidesco",
	"local market",
	"petrom",
	"lukoil",
	"rompetrol",
	"bemol",
	"tirex",
	"vento",
	"farmacia familiei",
	"felicia",
	"hippocrates",
	"orient",
	"glovo",
	"yandex",
	"bolt",
	"uber",
	"aliexpress",
	"temu",
	"emag",
	"ikea",
	"jysk",
	"zara",
	"decathlon",
	"sinsay",
	"pepco",
	"mcdonalds",
	"kfc",
	"andys",
	"la placinte",
	"darwin",
	"bomba"
];
/** Names recognised anywhere in a description, e.g. "lapte kaufland". */
var KNOWN_MERCHANTS = [
	...SHOPS,
	"netflix",
	"spotify",
	"youtube",
	"google",
	"amazon",
	"starnet",
	"orange",
	"moldcell",
	"moldtelecom",
	"premier energy",
	"energocom"
];
var MERCHANT_ALIASES = { nr1: "nr 1" };
/** Merchant of a row: a known name, else its description without tags and numbers. */
var merchantOf = (item) => {
	const words = bareDescription(item.search).replace(/#\S+/g, " ").replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
	const padded = ` ${words} `;
	const known = KNOWN_MERCHANTS.find((name) => padded.includes(` ${name} `));
	if (known) return {
		key: MERCHANT_ALIASES[known] || known,
		basis: "known"
	};
	const key = words.split(" ").filter((word) => !/^\d+$/.test(word)).join(" ");
	return key.length >= 3 ? {
		key,
		basis: "description"
	} : null;
};
var getMerchantStatistics = (ctx, args) => {
	if (!ctx.shareDescriptions) return { error: "The user disabled sharing descriptions, and merchants are read from them. Use hashtags or categories instead." };
	const range = rangeOf(args, yearAgoStart(), localToday());
	if ("error" in range) return range;
	const { from, to } = range;
	const previousTo = shiftDays$1(from, -1);
	const previousFrom = shiftDays$1(previousTo, -daysBetween(from, to));
	const needle = normalizeText(String(args.merchant || ""));
	const cats = Array.isArray(args.categories) && args.categories.length ? new Set(args.categories.map(String)) : null;
	const stats = /* @__PURE__ */ new Map();
	let unidentified = 0;
	let unidentifiedTotal = 0;
	const expenses = ctx.items.filter((i) => i.kind === "expense" && (!cats || cats.has(i.cat)));
	for (const item of expenses) {
		const inRange = item.date >= from && item.date <= to;
		const ref = needle ? bareDescription(item.search).includes(needle) ? {
			key: needle,
			basis: "description"
		} : null : merchantOf(item);
		if (!ref) {
			if (inRange && !needle) {
				unidentified += 1;
				unidentifiedTotal += item.amount;
			}
			continue;
		}
		const stat = stats.get(ref.key) || {
			...ref,
			total: 0,
			count: 0,
			previous: 0,
			lastDate: "",
			years: /* @__PURE__ */ new Map()
		};
		const year = item.date.slice(0, 4);
		stat.years.set(year, (stat.years.get(year) || 0) + item.amount);
		if (inRange) {
			stat.total += item.amount;
			stat.count += 1;
			if (item.date > stat.lastDate) stat.lastDate = item.date;
		} else if (item.date >= previousFrom && item.date <= previousTo) stat.previous += item.amount;
		stats.set(ref.key, stat);
	}
	const active = [...stats.values()].filter((s) => s.count > 0 || s.previous !== 0);
	const growth = (s) => s.total - s.previous;
	active.sort((a, b) => args.sort === "growth_desc" ? growth(b) - growth(a) : args.sort === "count_desc" ? b.count - a.count || b.total - a.total : b.total - a.total);
	const shown = active.slice(0, clampLimit$4(args.limit, 15, 60));
	const firstDate = expenses[expenses.length - 1]?.date;
	return {
		from,
		to,
		previousFrom,
		previousTo,
		previousPeriodComplete: !!firstDate && firstDate <= previousFrom,
		merchantCount: active.length,
		total: round(active.reduce((sum, s) => sum + s.total, 0)),
		truncated: active.length > shown.length,
		...!needle && {
			unidentifiedCount: unidentified,
			unidentifiedTotal: round(unidentifiedTotal)
		},
		columns: "merchant|basis|total|count|average|previousTotal|change|change%|lastDate",
		rows: shown.map((s) => `${cell(s.key)}|${s.basis}|${round(s.total)}|${s.count}|${s.count ? round(s.total / s.count) : 0}|${round(s.previous)}|${round(growth(s))}|${changePct(s.previous, s.total)}|${s.lastDate}`).join("\n"),
		yearColumns: "merchant|year|total (whole history)",
		years: shown.flatMap((s) => [...s.years.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([year, total]) => `${cell(s.key)}|${year}|${round(total)}`)).join("\n"),
		note: "Merchants are deduced from descriptions, because the app has no merchant field. basis=known is a recognised name; basis=description is the text itself and may be a product. unidentified rows have no usable text. When previousPeriodComplete is false, the change is not a fair comparison."
	};
};
var NO_TAG = "(no tag)";
var getIncomeSources = (ctx, args) => {
	const range = rangeOf(args, yearAgoStart(), localToday());
	if ("error" in range) return range;
	const income = ctx.items.filter((i) => i.kind === "income" && i.date >= range.from && i.date <= range.to);
	const total = sumAmounts(income);
	const sources = /* @__PURE__ */ new Map();
	for (const item of income) {
		const tags = new Set(extractHashtags(item.desc).map((tag) => `#${normalizeText(tag)}`));
		for (const key of tags.size ? tags : [NO_TAG]) {
			const source = sources.get(key) || {
				total: 0,
				count: 0,
				months: /* @__PURE__ */ new Map()
			};
			source.total += item.amount;
			source.count += 1;
			source.months.set(item.month, (source.months.get(item.month) || 0) + item.amount);
			sources.set(key, source);
		}
	}
	const sorted = [...sources.entries()].sort((a, b) => b[1].total - a[1].total);
	const shown = sorted.slice(0, clampLimit$4(args.limit, 12, 40));
	const monthRows = shown.flatMap(([key, source]) => [...source.months.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, amount]) => `${key}|${month}|${round(amount)}`));
	return {
		...range,
		total,
		count: income.length,
		sourceCount: sorted.length,
		truncated: sorted.length > shown.length || monthRows.length > AI_LIMITS.toolRowsMax,
		columns: "source|total|count|percentOfIncome|monthsWithIncome",
		rows: shown.map(([key, s]) => `${key}|${round(s.total)}|${s.count}|${total > 0 ? round(s.total / total * 100, 1) : 0}|${s.months.size}`).join("\n"),
		monthColumns: "source|month|total",
		months: monthRows.slice(0, AI_LIMITS.toolRowsMax).join("\n"),
		note: "Sources are the hashtags on income rows. A row with several hashtags counts in each of them, so sources can add up to more than total; total counts each row once."
	};
};
var addMonths = (date, count) => {
	const month = shiftMonth$1(date.slice(0, 7), count);
	const day = Math.min(Number(date.slice(8, 10)), daysInMonth(month));
	return `${month}-${String(day).padStart(2, "0")}`;
};
var cadenceName = (interval) => ({
	1: "monthly",
	3: "quarterly",
	6: "half-yearly",
	12: "yearly"
})[interval] || `every ${interval} months`;
/** Payments that repeat at a regular interval, with their estimated next date. */
var findSubscriptions = (ctx, lookback, minPayments, explicitMinPayments = false) => {
	const today = localToday();
	return recurringBuckets(ctx, lookback).flatMap((bucket) => {
		if (SHOPS.includes(merchantOf(bucket.items[0])?.key ?? "")) return [];
		const payments = bucket.items.filter((i) => i.amount > 0 && i.date <= today).sort((a, b) => a.date.localeCompare(b.date));
		const months = [...new Set(payments.map((p) => p.month))];
		if (months.length < 2 || payments.length / months.length > 1.34) return [];
		const gaps = months.slice(1).map((month, i) => monthGap(months[i], month));
		const interval = Math.round(median(gaps));
		const regular = gaps.filter((gap) => gap === interval).length / gaps.length;
		if (interval < 1 || interval > 12 || regular < .6) return [];
		const allowLongCadence = !explicitMinPayments && interval >= 6 && months.length >= 2;
		if (months.length < minPayments && !allowLongCadence) return [];
		const changes = [];
		for (let i = 1; i < payments.length; i++) {
			const before = payments[i - 1].amount;
			const after = payments[i].amount;
			if (Math.abs(after - before) / before > .02) changes.push({
				date: payments[i].date,
				from: before,
				to: after
			});
		}
		const fixed = changes.length <= Math.floor(payments.length / 3);
		const last = payments[payments.length - 1];
		const current = fixed ? last.amount : mean(payments.slice(-3).map((p) => p.amount));
		const next = addMonths(last.date, interval);
		const overdue = daysBetween(next, today);
		const status = overdue <= 7 ? "active" : overdue <= 31 ? "late" : "stopped";
		return [{
			name: cell(bucket.label).slice(0, 80),
			category: categoryName(last),
			categoryId: last.cat,
			items: payments,
			interval,
			type: fixed ? "fixed" : "variable",
			current,
			cadence: cadenceName(interval),
			yearly: current * 12 / interval,
			payments: payments.length,
			lastDate: last.date,
			next: status === "stopped" ? "" : next,
			status,
			changes: fixed ? changes : []
		}];
	});
};
var getSubscriptionDetails = (ctx, args) => {
	const lookback = clampLimit$4(args.months, 24, 60);
	const explicitMin = args.minPayments != null;
	const minPayments = Math.max(2, clampLimit$4(args.minPayments, 3, 12));
	const needle = normalizeText(String(args.name || ""));
	const found = findSubscriptions(ctx, lookback, minPayments, explicitMin).filter((s) => !needle || normalizeText(s.name).includes(needle));
	const wanted = args.includeStopped ? found : found.filter((s) => s.status !== "stopped");
	wanted.sort((a, b) => b.yearly - a.yearly);
	const shown = wanted.slice(0, clampLimit$4(args.limit, 20, 60));
	const running = wanted.filter((s) => s.status !== "stopped");
	return {
		lookbackMonths: lookback,
		matched: wanted.length,
		stoppedCount: found.filter((s) => s.status === "stopped").length,
		truncated: wanted.length > shown.length,
		estimatedYearlyCost: round(running.reduce((sum, s) => sum + s.yearly, 0)),
		estimatedMonthlyCost: round(running.reduce((sum, s) => sum + s.yearly, 0) / 12),
		columns: "name|category|type|currentAmount|cadence|yearlyCost|payments|lastPayment|nextExpected|status",
		rows: shown.map((s) => `${s.name}|${s.category}|${s.type}|${round(s.current)}|${s.cadence}|${round(s.yearly)}|${s.payments}|${s.lastDate}|${s.next}|${s.status}`).join("\n"),
		priceChangeColumns: "name|date|from|to|change%",
		priceChanges: shown.flatMap((s) => s.changes.map((c) => `${s.name}|${c.date}|${round(c.from)}|${round(c.to)}|${changePct(c.from, c.to)}`)).join("\n"),
		note: "Deduced from payments that repeat at a regular interval; the app stores no subscription list. Half-yearly and yearly payments are detected from 2+ occurrences inside the lookback window. type=variable is a regular bill whose amount changes (currentAmount is the average of the last 3). nextExpected and yearly costs are estimates and exclude stopped items."
	};
};
var VAGUE_WORDS = /* @__PURE__ */ new Set([
	"diverse",
	"altele",
	"altceva",
	"chestii",
	"ceva",
	"misc",
	"other",
	"others",
	"stuff",
	"things",
	"test",
	"xxx",
	"necunoscut",
	"unknown"
]);
var sameText = (a, b) => {
	const x = bareDescription(a.search);
	const y = bareDescription(b.search);
	if (!x || !y) return x === y && a.cat === b.cat;
	return Math.min(textSimilarity(x, y), textSimilarity(y, x)) >= .85;
};
var findDuplicates = (items) => {
	const byKey = /* @__PURE__ */ new Map();
	for (const item of items) {
		if (!item.amount) continue;
		const key = `${item.date}|${item.kind}|${item.amount}`;
		byKey.set(key, [...byKey.get(key) || [], item]);
	}
	const groups = [];
	for (const rows of byKey.values()) {
		const clusters = [];
		for (const row of rows) {
			const cluster = clusters.find((c) => sameText(c[0], row));
			if (cluster) cluster.push(row);
			else clusters.push([row]);
		}
		groups.push(...clusters.filter((c) => c.length > 1));
	}
	return groups;
};
var findNearDuplicates = (items) => {
	const byKindAmount = /* @__PURE__ */ new Map();
	for (const item of items) {
		if (!item.amount) continue;
		const key = `${item.kind}|${item.amount}`;
		const bucket = byKindAmount.get(key);
		if (bucket) bucket.push(item);
		else byKindAmount.set(key, [item]);
	}
	const pairs = [];
	for (const rows of byKindAmount.values()) {
		if (rows.length < 2) continue;
		const sorted = [...rows].sort((x, y) => x.date.localeCompare(y.date));
		for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
			const gap = daysBetween(sorted[i].date, sorted[j].date);
			if (gap === 0) continue;
			if (gap > 1) break;
			if (sameText(sorted[i], sorted[j])) pairs.push({
				a: sorted[i],
				b: sorted[j],
				dayGap: gap
			});
		}
	}
	return pairs;
};
var getDataQualityReport = (ctx, args) => {
	const today = localToday();
	const newest = ctx.items[0]?.date ?? today;
	const range = rangeOf(args, yearAgoStart(), newest > today ? newest : today);
	if ("error" in range) return range;
	const limit = clampLimit$4(args.limit, 15, 60);
	const items = ctx.items.filter((i) => i.date >= range.from && i.date <= range.to);
	const expenses = items.filter((i) => i.kind === "expense");
	const incomes = items.filter((i) => i.kind === "income");
	const refunds = expenses.filter((i) => i.amount < 0);
	const line = (item, extra) => [
		item.date,
		round(item.amount),
		categoryName(item),
		visibleDescription(item.desc, ctx.shareDescriptions),
		item.id ?? "",
		...extra === void 0 ? [] : [extra]
	].join("|");
	const list = (rows) => rows.slice(0, limit).join("\n");
	const duplicates = findDuplicates(items);
	const nearDuplicates = findNearDuplicates(items);
	const uncategorized = expenses.filter((i) => !categoryLabel(i.cat));
	const untaggedIncome = incomes.filter((i) => !extractHashtags(i.desc).length);
	const unclear = items.flatMap((item) => {
		const bare = bareDescription(item.search).replace(/#\S+/g, "").trim();
		if (!bare) return extractHashtags(item.desc).length ? [] : [{
			item,
			reason: "empty"
		}];
		return bare.length < 3 || VAGUE_WORDS.has(bare) ? [{
			item,
			reason: "vague"
		}] : [];
	});
	const amounts = /* @__PURE__ */ new Map();
	const merchants = /* @__PURE__ */ new Map();
	for (const item of ctx.items) {
		if (item.kind !== "expense" || !categoryLabel(item.cat)) continue;
		if (item.amount > 0) {
			const known = amounts.get(item.cat);
			if (known) known.push(item.amount);
			else amounts.set(item.cat, [item.amount]);
		}
		const merchant = merchantOf(item);
		if (!merchant) continue;
		const cats = merchants.get(merchant.key) || /* @__PURE__ */ new Map();
		cats.set(item.cat, (cats.get(item.cat) || 0) + 1);
		merchants.set(merchant.key, cats);
	}
	const typical = new Map([...amounts.entries()].filter(([, values]) => values.length >= 10).map(([cat, values]) => [cat, median(values)]));
	const suspicious = items.flatMap((item) => {
		if (!item.amount) return [{
			item,
			reason: "zero or unreadable amount"
		}];
		if (item.date > today) return [{
			item,
			reason: "future date"
		}];
		if (item.kind === "expense" && item.amount < 0) return [];
		const usual = item.kind === "expense" ? typical.get(item.cat) : void 0;
		return usual && item.amount >= usual * 10 ? [{
			item,
			reason: `${round(item.amount / usual, 1)}x the category median`
		}] : [];
	});
	const misplaced = expenses.flatMap((item) => {
		const merchant = categoryLabel(item.cat) ? merchantOf(item) : null;
		const cats = merchant && merchants.get(merchant.key);
		if (!cats) return [];
		const count = [...cats.values()].reduce((sum, n) => sum + n, 0);
		const [usual, usualCount] = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
		return count >= 5 && usualCount / count >= .8 && usual !== item.cat ? [{
			item,
			usual: `${categoryLabel(usual)} (${usualCount} of ${count})`
		}] : [];
	});
	return {
		...range,
		checked: items.length,
		duplicateGroups: duplicates.length,
		duplicateExtraAmount: round(duplicates.reduce((sum, group) => sum + (group[0].kind === "expense" ? group[0].amount * (group.length - 1) : 0), 0)),
		nearDuplicatePairs: nearDuplicates.length,
		uncategorizedCount: uncategorized.length,
		untaggedIncomeCount: untaggedIncome.length,
		unclearDescriptionCount: unclear.length,
		suspiciousAmountCount: suspicious.length,
		possiblyMiscategorizedCount: misplaced.length,
		refundCount: refunds.length,
		refundTotal: round(refunds.reduce((sum, item) => sum + Math.abs(item.amount), 0)),
		truncated: [
			duplicates,
			nearDuplicates,
			uncategorized,
			untaggedIncome,
			unclear,
			suspicious,
			misplaced
		].some((found) => found.length > limit),
		duplicateColumns: "date|amount|category|description|ids|copies",
		duplicates: list(duplicates.map((group) => [
			group[0].date,
			round(group[0].amount),
			categoryName(group[0]),
			visibleDescription(group[0].desc, ctx.shareDescriptions),
			group.map((i) => i.id ?? "").join(","),
			group.length
		].join("|"))),
		nearDuplicateColumns: "dateA|dateB|dayGap|amount|category|description|ids",
		nearDuplicates: list(nearDuplicates.map(({ a, b, dayGap }) => [
			a.date,
			b.date,
			dayGap,
			round(a.amount),
			categoryName(a),
			visibleDescription(a.desc, ctx.shareDescriptions),
			`${a.id ?? ""},${b.id ?? ""}`
		].join("|"))),
		uncategorizedColumns: "date|amount|category|description|id",
		uncategorized: list(uncategorized.map((item) => line(item))),
		untaggedIncomeColumns: "date|amount|description|id",
		untaggedIncome: list(untaggedIncome.map((item) => [
			item.date,
			round(item.amount),
			visibleDescription(item.desc, ctx.shareDescriptions),
			item.id ?? ""
		].join("|"))),
		unclearColumns: "date|amount|category|description|id|reason",
		unclear: list(unclear.map((row) => line(row.item, row.reason))),
		suspiciousColumns: "date|amount|category|description|id|reason",
		suspicious: list(suspicious.map((row) => line(row.item, row.reason))),
		miscategorizedColumns: "date|amount|category|description|id|usualCategory",
		miscategorized: list(misplaced.map((row) => line(row.item, row.usual))),
		note: "These are suspicions to check, not confirmed errors: equal purchases on the same or adjacent day can be real. Negative expense amounts are tracked separately as refunds, not outliers. Nothing was changed. Counts are complete; lists stop at the limit."
	};
};
var rangeProperties = {
	from: {
		type: "string",
		description: "Start YYYY-MM-DD or YYYY-MM. Default: last 12 months."
	},
	to: {
		type: "string",
		description: "End YYYY-MM-DD or YYYY-MM. Default today."
	}
};
var insightToolDeclarations = [
	{
		name: "get_merchant_statistics",
		description: "Spending per merchant or shop (Kaufland, Linella, Petrom...): total, visits, average, change versus the previous period of equal length, and totals per year. Use for \"how much did I spend at X\", \"which shop costs me most\" and \"where did my spending grow most\" (sort=growth_desc).",
		parameters: {
			type: "object",
			properties: {
				merchant: {
					type: "string",
					description: "One merchant name. Omit to rank all."
				},
				...rangeProperties,
				categories: {
					type: "array",
					items: { type: "string" },
					description: "Category ids from CATEGORIES."
				},
				sort: {
					type: "string",
					enum: [
						"total_desc",
						"growth_desc",
						"count_desc"
					]
				},
				limit: {
					type: "integer",
					description: "Max merchants, default 15."
				}
			}
		}
	},
	{
		name: "get_income_sources",
		description: "Income per source (hashtags on income rows) with the evolution of each source month by month.",
		parameters: {
			type: "object",
			properties: {
				...rangeProperties,
				limit: {
					type: "integer",
					description: "Max sources, default 12."
				}
			}
		}
	},
	{
		name: "get_subscription_details",
		description: "Subscriptions and regular bills: current amount, price changes, cadence, next expected payment, yearly cost and whether they seem stopped. Prefer this for subscription costs; detect_recurring is a broader scan for repeating expenses.",
		parameters: {
			type: "object",
			properties: {
				name: {
					type: "string",
					description: "Part of the name, e.g. \"netflix\". Omit for all."
				},
				includeStopped: {
					type: "boolean",
					description: "Also list ones that seem stopped."
				},
				months: {
					type: "integer",
					description: "Lookback in months, default 24, max 60."
				},
				minPayments: {
					type: "integer",
					description: "Minimum months with a payment, default 3."
				},
				limit: {
					type: "integer",
					description: "Max rows, default 20."
				}
			}
		}
	},
	{
		name: "get_data_quality_report",
		description: "Records worth checking: possible duplicates, missing categories, empty or vague descriptions, suspicious amounts or dates, and expenses in a different category than usual for the same merchant.",
		parameters: {
			type: "object",
			properties: {
				...rangeProperties,
				limit: {
					type: "integer",
					description: "Max rows per list, default 15."
				}
			}
		}
	}
];
var insightToolExecutors = {
	get_merchant_statistics: getMerchantStatistics,
	get_income_sources: getIncomeSources,
	get_subscription_details: getSubscriptionDetails,
	get_data_quality_report: getDataQualityReport
};
var INSIGHT_TOOL_LABELS = {
	get_merchant_statistics: "Analyzing merchants",
	get_income_sources: "Reviewing income sources",
	get_subscription_details: "Reviewing subscriptions",
	get_data_quality_report: "Checking data quality"
};
// src/ai/tools/analyticsTools.ts
init_constants();
init_utils();
init_model();
init_model$4();
init_data();
init_expenseTools();
var DAY_MS = 864e5;
var WEEKDAYS$1 = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday"
];
var shiftDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
var pctDelta$1 = (from, to) => from ? `${round((to - from) / Math.abs(from) * 100, 1)}%` : "n/a";
var getUpcomingObligations = (ctx, args) => {
	const days = clampLimit$4(args.days, 30, 180);
	const includeSubscriptions = args.includeSubscriptions !== false;
	const includeLoans = args.includeLoans !== false;
	const today = localToday();
	const endDate = shiftDays(today, days);
	const rows = [];
	if (includeSubscriptions) {
		const subs = findSubscriptions(ctx, 36, 3).filter((s) => s.status !== "stopped" && s.next);
		for (const sub of subs) for (let step = 0; step < 24; step += 1) {
			const due = addMonths(sub.next, step * sub.interval);
			if (due > endDate) break;
			if (due < today) {
				if (step === 0 && sub.status === "late") rows.push({
					date: due,
					kind: "subscription",
					name: sub.name,
					category: sub.category,
					amount: round(sub.current),
					cadence: sub.cadence,
					status: "late"
				});
				continue;
			}
			rows.push({
				date: due,
				kind: "subscription",
				name: sub.name,
				category: sub.category,
				amount: round(sub.current),
				cadence: sub.cadence,
				status: "expected"
			});
		}
	}
	if (includeLoans && ctx.loans.length) {
		const seenLoanDates = /* @__PURE__ */ new Set();
		for (const loan of ctx.loans) {
			if (loan.status !== "active") continue;
			const source = ctx.loanSources.get(loan.id);
			const sim = source ? getLoanSimulator(source) : null;
			if (sim) {
				const base = sim.baseline();
				for (const row of base.rows) {
					if (row.paid) continue;
					if (row.date < today || row.date > endDate) continue;
					const amount = round(row.installment + row.fee);
					const key = `${loan.id}|${row.date}|${amount}`;
					seenLoanDates.add(key);
					rows.push({
						date: row.date,
						kind: "loan",
						name: cell(loan.name),
						category: "Loan",
						amount,
						cadence: row.extra ? "planned extra" : "scheduled",
						status: row.extra ? "planned" : "scheduled"
					});
				}
			} else for (const row of loan.upcoming) {
				if (!row.date || row.date < today || row.date > endDate) continue;
				const amount = round(Number(row.installment) || 0);
				if (!(amount > 0)) continue;
				seenLoanDates.add(`${loan.id}|${row.date}|${amount}`);
				rows.push({
					date: row.date,
					kind: "loan",
					name: cell(loan.name),
					category: "Loan",
					amount,
					cadence: "scheduled",
					status: "scheduled"
				});
			}
		}
		for (const payment of ctx.loanPayments) {
			if (!payment.simulated) continue;
			if (payment.date < today || payment.date > endDate) continue;
			const amount = round(payment.installment + payment.fee);
			if (!(amount > 0)) continue;
			const key = `${payment.loanId}|${payment.date}|${amount}`;
			if (seenLoanDates.has(key)) continue;
			rows.push({
				date: payment.date,
				kind: "loan",
				name: cell(payment.loan),
				category: "Loan",
				amount,
				cadence: payment.extra ? "planned extra" : "planned",
				status: "planned"
			});
		}
	}
	rows.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
	const subscriptionsTotal = round(rows.filter((r) => r.kind === "subscription").reduce((s, r) => s + r.amount, 0));
	const loansTotal = round(rows.filter((r) => r.kind === "loan").reduce((s, r) => s + r.amount, 0));
	return {
		from: today,
		to: endDate,
		days,
		count: rows.length,
		subscriptionsTotal,
		loansTotal,
		totalDue: round(subscriptionsTotal + loansTotal),
		columns: "date|kind|name|category|amount|cadence|status",
		rows: rows.map((r) => [
			r.date,
			r.kind,
			r.name,
			r.category,
			r.amount,
			r.cadence,
			r.status
		].join("|")).join("\n"),
		note: "Combines estimated next dates of detected recurring subscriptions and scheduled/planned loan installments. Subscription dates and variable amounts are estimates from past payments."
	};
};
var getYearSummary = (ctx, args) => {
	const year = String(args.year || localToday().slice(0, 4)).trim();
	if (!/^\d{4}$/.test(year)) return { error: "year must be YYYY" };
	const compareWithPrevious = args.compareWithPrevious !== false;
	const prevYear = String(Number(year) - 1);
	const inYear = ctx.items.filter((i) => i.date.startsWith(year));
	const expenses = inYear.filter((i) => i.kind === "expense");
	const incomes = inYear.filter((i) => i.kind === "income");
	const spent = sumAmounts(expenses);
	const income = sumAmounts(incomes);
	const saved = round(income - spent);
	const savingsRatePercent = income > 0 ? round(saved / income * 100, 1) : null;
	const prevItems = compareWithPrevious ? ctx.items.filter((i) => i.date.startsWith(prevYear)) : [];
	const hasPrev = prevItems.length > 0;
	const prevExpenses = prevItems.filter((i) => i.kind === "expense");
	const prevIncomes = prevItems.filter((i) => i.kind === "income");
	const prevSpent = sumAmounts(prevExpenses);
	const prevIncome = sumAmounts(prevIncomes);
	const prevSaved = round(prevIncome - prevSpent);
	const monthsData = [];
	for (let m = 1; m <= 12; m += 1) {
		const key = `${year}-${String(m).padStart(2, "0")}`;
		const rows = inYear.filter((i) => i.month === key);
		if (!rows.length) continue;
		const moInc = sumAmounts(rows.filter((i) => i.kind === "income"));
		const moSp = sumAmounts(rows.filter((i) => i.kind === "expense"));
		const moSav = round(moInc - moSp);
		monthsData.push({
			month: key,
			income: moInc,
			spent: moSp,
			saved: moSav,
			rate: moInc > 0 ? round(moSav / moInc * 100, 1) : null
		});
	}
	const byCat = /* @__PURE__ */ new Map();
	for (const e of expenses) byCat.set(e.cat, (byCat.get(e.cat) || 0) + e.amount);
	const prevByCat = /* @__PURE__ */ new Map();
	for (const e of prevExpenses) prevByCat.set(e.cat, (prevByCat.get(e.cat) || 0) + e.amount);
	const categoryRows = [.../* @__PURE__ */ new Set([...byCat.keys(), ...hasPrev ? prevByCat.keys() : []])].map((cat) => {
		const cur = byCat.get(cat) || 0;
		const prev = prevByCat.get(cat) || 0;
		return {
			label: `${cat}=${categoryLabel(cat) || "Uncategorized"}`,
			cur,
			prev
		};
	}).sort((a, b) => b.cur - a.cur);
	const merchantTotals = /* @__PURE__ */ new Map();
	if (ctx.shareDescriptions) for (const e of expenses) {
		const ref = merchantOf(e);
		if (!ref) continue;
		const cur = merchantTotals.get(ref.key) || {
			total: 0,
			count: 0
		};
		cur.total += e.amount;
		cur.count += 1;
		merchantTotals.set(ref.key, cur);
	}
	const topMerchants = [...merchantTotals.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 10);
	let loanPaid = 0;
	let loanInterest = 0;
	let loanPrincipal = 0;
	let loanHasData = false;
	for (const loan of ctx.loans) {
		const source = ctx.loanSources.get(loan.id);
		const sim = source ? getLoanSimulator(source) : null;
		if (sim) for (const row of sim.baseline().rows) {
			if (!row.paid || !row.date.startsWith(year)) continue;
			loanHasData = true;
			loanPaid += row.installment + row.fee;
			loanInterest += row.interest;
			loanPrincipal += row.principal;
		}
	}
	if (!loanHasData) {
		const yearLoanPayments = ctx.loanPayments.filter((p) => !p.simulated && p.date.startsWith(year));
		if (yearLoanPayments.length) {
			loanHasData = true;
			loanPaid = yearLoanPayments.reduce((s, p) => s + p.installment + p.fee, 0);
		}
	}
	let fundYear = null;
	if (ctx.goalsEnabled && ctx.emergencyFund) {
		const entries = (ctx.emergencyFund.contributions ?? []).filter((c) => c.month.startsWith(year));
		let deposits = 0;
		let withdrawals = 0;
		for (const c of entries) if (c.amount > 0) deposits += c.amount;
		else withdrawals += Math.abs(c.amount);
		fundYear = {
			deposits: round(deposits),
			withdrawals: round(withdrawals),
			netChange: round(deposits - withdrawals),
			movements: entries.length
		};
	}
	const bestSaving = [...monthsData].sort((a, b) => b.saved - a.saved)[0];
	const worstSaving = [...monthsData].sort((a, b) => a.saved - b.saved)[0];
	const highestSpend = [...monthsData].sort((a, b) => b.spent - a.spent)[0];
	return {
		year,
		monthsWithData: monthsData.length,
		spent,
		income,
		saved,
		savingsRatePercent,
		avgMonthlySpend: monthsData.length ? round(spent / monthsData.length) : 0,
		avgMonthlyIncome: monthsData.length ? round(income / monthsData.length) : 0,
		expenseCount: expenses.length,
		incomeCount: incomes.length,
		bestSavingMonth: bestSaving ? `${bestSaving.month}|saved ${bestSaving.saved}` : null,
		worstSavingMonth: worstSaving ? `${worstSaving.month}|saved ${worstSaving.saved}` : null,
		highestSpendMonth: highestSpend ? `${highestSpend.month}|spent ${highestSpend.spent}` : null,
		...hasPrev && { previousYear: {
			year: prevYear,
			spent: prevSpent,
			income: prevIncome,
			saved: prevSaved,
			spentChange: round(spent - prevSpent),
			spentChangePct: pctDelta$1(prevSpent, spent),
			incomeChange: round(income - prevIncome),
			incomeChangePct: pctDelta$1(prevIncome, income),
			savedChange: round(saved - prevSaved)
		} },
		...loanHasData && { loansInYear: {
			totalPaid: round(loanPaid),
			...loanPrincipal > 0 && { principalPaid: round(loanPrincipal) },
			...loanInterest > 0 && { interestPaid: round(loanInterest) }
		} },
		...fundYear && { emergencyFundInYear: fundYear },
		categoriesColumns: hasPrev ? "category|spent|prevYear|change|change%" : "category|spent|sharePercent",
		categories: categoryRows.map((c) => hasPrev ? `${c.label}|${round(c.cur)}|${round(c.prev)}|${round(c.cur - c.prev)}|${pctDelta$1(c.prev, c.cur)}` : `${c.label}|${round(c.cur)}|${spent > 0 ? round(c.cur / spent * 100, 1) : 0}`).join("\n"),
		monthsColumns: "month|income|spent|saved|savingsRate%",
		months: monthsData.map((m) => `${m.month}|${m.income}|${m.spent}|${m.saved}|${m.rate === null ? "n/a" : m.rate}`).join("\n"),
		...topMerchants.length > 0 && {
			topMerchantsColumns: "merchant|total|count",
			topMerchants: topMerchants.map(([name, s]) => `${cell(name)}|${round(s.total)}|${s.count}`).join("\n")
		}
	};
};
var getFinancialHealth = (ctx, args) => {
	const lookback = clampLimit$4(args.lookbackMonths, 12, 36);
	const today = localToday();
	const currentMonth = today.slice(0, 7);
	const pastMonths = [...new Set(ctx.items.filter((i) => i.month < currentMonth).map((i) => i.month))].sort().slice(-lookback);
	const summarizeMonths = (months) => {
		const set = new Set(months);
		const rows = ctx.items.filter((i) => set.has(i.month));
		const inc = sumAmounts(rows.filter((i) => i.kind === "income"));
		const sp = sumAmounts(rows.filter((i) => i.kind === "expense"));
		const n = months.length || 1;
		const rate = inc > 0 ? round((inc - sp) / inc * 100, 1) : null;
		return {
			months: months.length,
			avgIncome: round(inc / n),
			avgExpenses: round(sp / n),
			avgSurplus: round((inc - sp) / n),
			savingsRatePercent: rate
		};
	};
	const period = summarizeMonths(pastMonths);
	const recent3 = summarizeMonths(pastMonths.slice(-3));
	const pastSet = new Set(pastMonths);
	const pastExpenses = ctx.items.filter((i) => i.kind === "expense" && pastSet.has(i.month));
	let essentialTotal = 0;
	let discretionaryTotal = 0;
	for (const e of pastExpenses) if (NON_ESSENTIAL_CATEGORY_IDS.has(String(e.cat ?? ""))) discretionaryTotal += e.amount;
	else essentialTotal += e.amount;
	const spendSum = essentialTotal + discretionaryTotal;
	const essentialSharePercent = spendSum > 0 ? round(essentialTotal / spendSum * 100, 1) : null;
	const discretionarySharePercent = spendSum > 0 ? round(discretionaryTotal / spendSum * 100, 1) : null;
	const activeLoans = ctx.loans.filter((l) => l.status === "active");
	const monthlyLoanInstallments = round(activeLoans.reduce((s, l) => s + l.nextInstallment, 0));
	const totalRemainingDebt = round(activeLoans.reduce((s, l) => s + l.remainingPrincipal, 0));
	const debtToIncomePercent = period.avgIncome > 0 && monthlyLoanInstallments > 0 ? round(monthlyLoanInstallments / period.avgIncome * 100, 1) : monthlyLoanInstallments === 0 ? 0 : null;
	const activeSubs = findSubscriptions(ctx, 24, 3).filter((s) => s.status !== "stopped");
	const subscriptionMonthlyCost = round(activeSubs.reduce((s, sub) => s + sub.yearly, 0) / 12);
	const subscriptionShareOfIncomePercent = period.avgIncome > 0 ? round(subscriptionMonthlyCost / period.avgIncome * 100, 1) : null;
	const subscriptionShareOfSpendPercent = period.avgExpenses > 0 ? round(subscriptionMonthlyCost / period.avgExpenses * 100, 1) : null;
	const totalAllIncome = sumAmounts(ctx.items.filter((i) => i.kind === "income"));
	const totalAllSpent = sumAmounts(ctx.items.filter((i) => i.kind === "expense"));
	const cumulativeSaved = round(totalAllIncome - totalAllSpent);
	const historyRunwayMonths = cumulativeSaved > 0 && period.avgExpenses > 0 ? round(cumulativeSaved / period.avgExpenses, 1) : null;
	let emergencyFundMetrics = null;
	if (ctx.goalsEnabled && ctx.emergencyFund) {
		const fund = ctx.emergencyFund;
		const avgEssential = averageEssentialSpendFromItems(ctx.items);
		const target = resolveTarget(fund, avgEssential);
		emergencyFundMetrics = {
			balance: round(fund.balance),
			target: round(target),
			targetProgressPercent: round(progressRatio(fund.balance, target) * 100, 1),
			monthsCoveredEssential: round(monthsCovered(fund.balance, avgEssential), 1),
			monthsCoveredTotalSpend: period.avgExpenses > 0 ? round(fund.balance / period.avgExpenses, 1) : null
		};
	}
	let netWorthMetrics = null;
	if (ctx.netWorthEnabled && ctx.netWorth) {
		const nw = ctx.netWorth;
		netWorthMetrics = {
			netWorth: nw.netWorth,
			assets: nw.assets,
			liabilities: nw.liabilities,
			debtToAssetPercent: nw.assets > 0 ? round(nw.liabilities / nw.assets * 100, 1) : null
		};
	}
	let budgetMetrics = null;
	const completeCount = countCompleteExpenseMonths(ctx.items, currentMonth);
	const { options, defaultWindow } = budgetChoices(completeCount);
	if (options.length) {
		const baseline = buildBudgetBaseline(ctx.items, currentMonth, defaultWindow);
		if (baseline) {
			const rings = buildBudgets(baseline);
			const summary = summarizeBudgets(rings);
			budgetMetrics = {
				month: currentMonth,
				window: defaultWindow,
				spent: summary.spent,
				budget: summary.budget,
				ratio: round(summary.ratio, 3),
				categoriesTotal: rings.length,
				categoriesOverBudget: summary.over
			};
		}
	}
	return {
		asOf: today,
		lookbackMonthsRequested: lookback,
		completedMonthsAnalyzed: pastMonths.length,
		periodFrom: pastMonths[0] ?? null,
		periodTo: pastMonths[pastMonths.length - 1] ?? null,
		cashFlow: {
			avgMonthlyIncome: period.avgIncome,
			avgMonthlyExpenses: period.avgExpenses,
			avgMonthlySurplus: period.avgSurplus,
			savingsRatePercent: period.savingsRatePercent,
			recent3MonthsSavingsRatePercent: recent3.savingsRatePercent,
			recent3MonthsAvgSurplus: recent3.avgSurplus
		},
		spendingSplit: {
			essentialMonthlyAvg: pastMonths.length ? round(essentialTotal / pastMonths.length) : 0,
			discretionaryMonthlyAvg: pastMonths.length ? round(discretionaryTotal / pastMonths.length) : 0,
			essentialSharePercent,
			discretionarySharePercent
		},
		debt: {
			activeLoans: activeLoans.length,
			totalRemainingPrincipal: totalRemainingDebt,
			monthlyInstallments: monthlyLoanInstallments,
			debtToIncomePercent
		},
		subscriptions: {
			activeCount: activeSubs.length,
			estimatedMonthlyCost: subscriptionMonthlyCost,
			shareOfIncomePercent: subscriptionShareOfIncomePercent,
			shareOfSpendPercent: subscriptionShareOfSpendPercent
		},
		savingsRunway: {
			cumulativeHistorySaved: cumulativeSaved,
			historyRunwayTotalSpendMonths: historyRunwayMonths
		},
		...emergencyFundMetrics && { emergencyFund: emergencyFundMetrics },
		...netWorthMetrics && { netWorth: netWorthMetrics },
		...budgetMetrics && { currentMonthBudget: budgetMetrics },
		note: "Ratios are computed from completed months in the lookback window. Essential spend excludes Entertainment, Gifts, Travel and Investment. Loan installments are shown from active loan schedules (may overlap with Housing expenses if logged there)."
	};
};
var getTagStatistics = (ctx, args) => {
	const kind = args.kind === "income" || args.kind === "all" ? args.kind : "expense";
	const today = localToday();
	const firstDate = ctx.items.length ? ctx.items[ctx.items.length - 1].date : today;
	const range = rangeOf(args, firstDate, today);
	if ("error" in range) return range;
	const filtered = ctx.items.filter((i) => (kind === "all" || i.kind === kind) && i.date >= range.from && i.date <= range.to);
	const rawTag = String(args.tag || "").replace(/^#+/, "").trim();
	const target = rawTag ? normalizeText(rawTag) : "";
	if (target) {
		const matched = filtered.filter((item) => extractHashtags(item.desc).map((t) => normalizeText(t)).includes(target));
		const total = sumAmounts(matched);
		const byYear = /* @__PURE__ */ new Map();
		const byMonth = /* @__PURE__ */ new Map();
		const byCat = /* @__PURE__ */ new Map();
		for (const item of matched) {
			const y = item.date.slice(0, 4);
			const yCur = byYear.get(y) || {
				total: 0,
				count: 0
			};
			yCur.total += item.amount;
			yCur.count += 1;
			byYear.set(y, yCur);
			const mCur = byMonth.get(item.month) || {
				total: 0,
				count: 0
			};
			mCur.total += item.amount;
			mCur.count += 1;
			byMonth.set(item.month, mCur);
			const catKey = item.kind === "income" ? "income" : `${item.cat}=${categoryLabel(item.cat) || "Uncategorized"}`;
			const cCur = byCat.get(catKey) || {
				total: 0,
				count: 0
			};
			cCur.total += item.amount;
			cCur.count += 1;
			byCat.set(catKey, cCur);
		}
		const monthEntries = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
		const topTx = [...matched].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 10);
		return {
			tag: `#${target}`,
			kind,
			...range,
			matched: matched.length,
			total,
			average: matched.length ? round(total / matched.length) : 0,
			monthsWithTag: byMonth.size,
			firstDate: matched[matched.length - 1]?.date ?? null,
			lastDate: matched[0]?.date ?? null,
			yearColumns: "year|total|count",
			years: [...byYear.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([y, s]) => `${y}|${round(s.total)}|${s.count}`).join("\n"),
			monthColumns: "month|total|count",
			months: monthEntries.slice(-24).map(([m, s]) => `${m}|${round(s.total)}|${s.count}`).join("\n"),
			categoryColumns: "category|total|count",
			categories: [...byCat.entries()].sort((a, b) => b[1].total - a[1].total).map(([c, s]) => `${c}|${round(s.total)}|${s.count}`).join("\n"),
			topTransactionsColumns: "date|amount|category|description",
			topTransactions: topTx.map((i) => [
				i.date,
				round(i.amount),
				i.kind === "income" ? "income" : categoryLabel(i.cat) || "Uncategorized",
				visibleDescription(i.desc, ctx.shareDescriptions)
			].join("|")).join("\n")
		};
	}
	const stats = /* @__PURE__ */ new Map();
	let untaggedCount = 0;
	let untaggedTotal = 0;
	for (const item of filtered) {
		const tags = [...new Set(extractHashtags(item.desc).map((t) => `#${normalizeText(t)}`))];
		if (!tags.length) {
			untaggedCount += 1;
			untaggedTotal += item.amount;
			continue;
		}
		for (const tag of tags) {
			const cur = stats.get(tag) || {
				total: 0,
				count: 0,
				months: /* @__PURE__ */ new Set(),
				lastDate: ""
			};
			cur.total += item.amount;
			cur.count += 1;
			cur.months.add(item.month);
			if (item.date > cur.lastDate) cur.lastDate = item.date;
			stats.set(tag, cur);
		}
	}
	const limit = clampLimit$4(args.limit, 20, 60);
	const ranked = [...stats.entries()].sort((a, b) => b[1].total - a[1].total);
	const shown = ranked.slice(0, limit);
	return {
		kind,
		...range,
		totalRecords: filtered.length,
		tagCount: ranked.length,
		untaggedCount,
		untaggedTotal: round(untaggedTotal),
		truncated: ranked.length > shown.length,
		columns: "tag|total|count|average|months|lastDate",
		rows: shown.map(([tag, s]) => `${tag}|${round(s.total)}|${s.count}|${round(s.total / s.count)}|${s.months.size}|${s.lastDate}`).join("\n"),
		note: "A transaction with multiple hashtags counts in each tag. Pass tag=\"#name\" for yearly, monthly and category breakdown of one tag."
	};
};
var getSpendingPatterns = (ctx, args) => {
	const kind = args.kind === "income" ? "income" : "expense";
	const today = localToday();
	const firstDate = ctx.items.length ? ctx.items[ctx.items.length - 1].date : today;
	const range = rangeOf(args, firstDate, today);
	if ("error" in range) return range;
	const cats = Array.isArray(args.categories) && args.categories.length ? new Set(args.categories.map((c) => resolveCategoryArg(c) || String(c))) : null;
	const rows = ctx.items.filter((i) => i.kind === kind && i.date >= range.from && i.date <= range.to && (!cats || cats.has(i.cat)));
	if (!rows.length) return {
		kind,
		...range,
		matched: 0,
		note: "No matching transactions in this period."
	};
	const byYm = /* @__PURE__ */ new Map();
	for (const item of rows) {
		const cur = byYm.get(item.month) || {
			total: 0,
			count: 0
		};
		cur.total += item.amount;
		cur.count += 1;
		byYm.set(item.month, cur);
	}
	const calMonths = /* @__PURE__ */ new Map();
	for (const [ym, data] of byYm.entries()) {
		const mo = Number(ym.slice(5, 7));
		const entry = calMonths.get(mo) || {
			totals: [],
			counts: []
		};
		entry.totals.push(data.total);
		entry.counts.push(data.count);
		calMonths.set(mo, entry);
	}
	const seasonality = [...calMonths.entries()].sort((a, b) => a[0] - b[0]).map(([mo, data]) => ({
		monthNum: mo,
		name: monthNames[mo - 1],
		years: data.totals.length,
		avgTotal: round(mean(data.totals)),
		avgCount: round(mean(data.counts), 1)
	}));
	const highestSeason = [...seasonality].sort((a, b) => b.avgTotal - a.avgTotal)[0];
	const lowestSeason = [...seasonality].sort((a, b) => a.avgTotal - b.avgTotal)[0];
	const byWeekday = /* @__PURE__ */ new Map();
	for (let d = 0; d < 7; d += 1) byWeekday.set(d, {
		total: 0,
		count: 0,
		days: /* @__PURE__ */ new Set()
	});
	for (const item of rows) {
		const d = (/* @__PURE__ */ new Date(`${item.date}T12:00:00Z`)).getUTCDay();
		const bucket = byWeekday.get(d);
		bucket.total += item.amount;
		bucket.count += 1;
		bucket.days.add(item.date);
	}
	let weekdayTotal = 0;
	let weekdayCount = 0;
	let weekendTotal = 0;
	let weekendCount = 0;
	for (const [d, b] of byWeekday.entries()) if (d === 0 || d === 6) {
		weekendTotal += b.total;
		weekendCount += b.count;
	} else {
		weekdayTotal += b.total;
		weekdayCount += b.count;
	}
	const grandTotal = weekdayTotal + weekendTotal;
	const domBuckets = [
		{
			label: "01-10",
			total: 0,
			count: 0
		},
		{
			label: "11-20",
			total: 0,
			count: 0
		},
		{
			label: "21-31",
			total: 0,
			count: 0
		}
	];
	for (const item of rows) {
		const day = Number(item.date.slice(8, 10));
		const idx = day <= 10 ? 0 : day <= 20 ? 1 : 2;
		domBuckets[idx].total += item.amount;
		domBuckets[idx].count += 1;
	}
	const byYear = /* @__PURE__ */ new Map();
	for (const item of rows) {
		if (item.amount <= 0) continue;
		const y = item.date.slice(0, 4);
		const list = byYear.get(y);
		if (list) list.push(item.amount);
		else byYear.set(y, [item.amount]);
	}
	const ticketTrend = [...byYear.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([y, values]) => ({
		year: y,
		count: values.length,
		total: round(values.reduce((s, v) => s + v, 0)),
		avg: round(mean(values)),
		med: round(median(values))
	}));
	return {
		kind,
		...range,
		matched: rows.length,
		total: round(grandTotal),
		highestSeasonMonth: highestSeason ? `${highestSeason.name}|avg ${highestSeason.avgTotal}` : null,
		lowestSeasonMonth: lowestSeason ? `${lowestSeason.name}|avg ${lowestSeason.avgTotal}` : null,
		seasonalityColumns: "month|yearsObserved|avgMonthlyTotal|avgTransactions",
		seasonality: seasonality.map((s) => `${s.name}|${s.years}|${s.avgTotal}|${s.avgCount}`).join("\n"),
		weekdayVsWeekend: {
			weekdayTotal: round(weekdayTotal),
			weekdayCount,
			weekendTotal: round(weekendTotal),
			weekendCount,
			weekendSharePercent: grandTotal > 0 ? round(weekendTotal / grandTotal * 100, 1) : 0
		},
		weekdayColumns: "weekday|total|count|avgPerTransaction|activeDays",
		weekdays: [
			1,
			2,
			3,
			4,
			5,
			6,
			0
		].map((d) => {
			const b = byWeekday.get(d);
			return `${WEEKDAYS$1[d]}|${round(b.total)}|${b.count}|${b.count ? round(b.total / b.count) : 0}|${b.days.size}`;
		}).join("\n"),
		monthPeriodColumns: "daysOfMonth|total|sharePercent|count|avgTransaction",
		monthPeriods: domBuckets.map((b) => `${b.label}|${round(b.total)}|${grandTotal > 0 ? round(b.total / grandTotal * 100, 1) : 0}|${b.count}|${b.count ? round(b.total / b.count) : 0}`).join("\n"),
		ticketTrendColumns: "year|positiveRows|total|avgTransaction|medianTransaction",
		ticketTrend: ticketTrend.map((t) => `${t.year}|${t.count}|${t.total}|${t.avg}|${t.med}`).join("\n")
	};
};
var analyticsToolDeclarations = [
	{
		name: "get_upcoming_obligations",
		description: "Unified calendar of upcoming fixed payments for the next N days (default 30, max 180): combines active recurring subscriptions and scheduled/planned loan installments in date order, with totals per type. Use for \"what bills are coming up\", \"how much do I need in the next 30 days\".",
		parameters: {
			type: "object",
			properties: {
				days: {
					type: "integer",
					description: "Horizon in days from today, default 30, max 180."
				},
				includeSubscriptions: {
					type: "boolean",
					description: "Include detected recurring subscriptions. Default true."
				},
				includeLoans: {
					type: "boolean",
					description: "Include active loan installments and planned payments. Default true."
				}
			}
		}
	},
	{
		name: "get_year_summary",
		description: "Complete annual financial review for one calendar year: income, spending, savings, savings rate, YoY comparison vs previous year per category, monthly breakdown, best/worst saving months, top merchants, loan payments/interest paid that year, and emergency fund net change. Prefer this for \"how was my 2026\" or annual review questions.",
		parameters: {
			type: "object",
			properties: {
				year: {
					type: "string",
					description: "YYYY. Default current year."
				},
				compareWithPrevious: {
					type: "boolean",
					description: "Compare totals and categories with year - 1. Default true."
				}
			}
		}
	},
	{
		name: "get_financial_health",
		description: "Deterministic personal finance health scoreboard: 3m/12m savings rate, essential vs discretionary spending split, debt-to-income ratio, subscription burden, savings runway, emergency fund coverage, net worth debt-to-asset ratio and current-month budget adherence. Prefer this for \"how healthy are my finances\" or financial checkup questions.",
		parameters: {
			type: "object",
			properties: { lookbackMonths: {
				type: "integer",
				description: "Completed months to average, default 12, max 36."
			} }
		}
	},
	{
		name: "get_tag_statistics",
		description: "Analytics for hashtags (#vacanta, #masina, #lunch, #salary...): omit tag to rank all hashtags with totals, counts, averages and active months; pass tag for yearly, monthly and category breakdown plus top transactions.",
		parameters: {
			type: "object",
			properties: {
				tag: {
					type: "string",
					description: "Optional hashtag (with or without #). Omit to rank all tags."
				},
				kind: {
					type: "string",
					enum: [
						"expense",
						"income",
						"all"
					],
					description: "Default expense."
				},
				from: {
					type: "string",
					description: "Start YYYY-MM-DD or YYYY-MM. Default: whole history."
				},
				to: {
					type: "string",
					description: "End YYYY-MM-DD or YYYY-MM. Default today."
				},
				limit: {
					type: "integer",
					description: "Max tags to list when tag is omitted, default 20."
				}
			}
		}
	},
	{
		name: "get_spending_patterns",
		description: "Behavioral spending patterns: calendar-month seasonality (Jan-Dec averages across years), weekday vs weekend split, start/mid/end-of-month (payday effect) buckets, and yearly average/median transaction size trend. Use for \"when do I spend most\", \"seasonality\", \"weekend vs weekday\" or \"is my average purchase growing\".",
		parameters: {
			type: "object",
			properties: {
				kind: {
					type: "string",
					enum: ["expense", "income"],
					description: "Default expense."
				},
				categories: {
					type: "array",
					items: { type: "string" },
					description: "Optional category ids or names to focus on."
				},
				from: {
					type: "string",
					description: "Start YYYY-MM-DD or YYYY-MM. Default: whole history."
				},
				to: {
					type: "string",
					description: "End YYYY-MM-DD or YYYY-MM. Default today."
				}
			}
		}
	}
];
var analyticsToolExecutors = {
	get_upcoming_obligations: getUpcomingObligations,
	get_year_summary: getYearSummary,
	get_financial_health: getFinancialHealth,
	get_tag_statistics: getTagStatistics,
	get_spending_patterns: getSpendingPatterns
};
var ANALYTICS_TOOL_LABELS = {
	get_upcoming_obligations: "Checking upcoming bills and payments",
	get_year_summary: "Summarizing the year",
	get_financial_health: "Calculating financial health",
	get_tag_statistics: "Analyzing hashtags",
	get_spending_patterns: "Analyzing spending patterns"
};
// src/ai/tools/loanTools.ts
init_familyTools();
init_config();
init_data();
var loanParam = {
	type: "string",
	description: "Loan name from LOANS. Optional when the user has a single active loan."
};
var dateParam = (what) => ({
	type: "string",
	description: `${what} YYYY-MM-DD or YYYY-MM. Default today.`
});
var feeParams = {
	feePercent: {
		type: "number",
		description: "Early repayment commission as % of the amount, if the bank charges one."
	},
	feeAmount: {
		type: "number",
		description: "Fixed early repayment commission."
	}
};
var loanToolDeclarations = [
	{
		name: "simulate_extra_payment",
		description: "What-if for one early/extra payment: interest saved, new payoff date and months saved (reduce_term), or the new lower installment (reduce_installment). Use for \"how much would I save if I prepay X\". For a prepayment plus another future change (rate, second extra), use simulate_loan_scenario instead.",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				amount: {
					type: "number",
					description: "Extra payment amount."
				},
				date: dateParam("Payment date"),
				strategy: {
					type: "string",
					enum: [
						"compare",
						"reduce_term",
						"reduce_installment"
					],
					description: "Default compare (both)."
				},
				...feeParams
			},
			required: ["amount"]
		}
	},
	{
		name: "get_extra_payments_impact",
		description: "Effect of the early payments the user already made: interest saved, payoff date with vs without them, months/time saved, installment now vs without them, and the contribution of each extra payment.",
		parameters: {
			type: "object",
			properties: {
				loan: {
					type: "string",
					description: "Loan name. Omit for every loan with extra payments."
				},
				includePlanned: {
					type: "boolean",
					description: "Also count planned (not yet made) extra payments. Default false."
				},
				perPayment: {
					type: "boolean",
					description: "List each extra payment. Default true."
				}
			}
		}
	},
	{
		name: "simulate_recurring_extra",
		description: "What-if for paying an extra amount with every installment (or every N months), optionally plus a one-time payment: new payoff date, months saved, interest saved, total extra paid. If the user also wants a future rate change, use simulate_loan_scenario.",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				extraAmount: {
					type: "number",
					description: "Extra paid each time."
				},
				everyMonths: {
					type: "integer",
					description: "1 = with every installment (default), 3 = quarterly, 12 = yearly."
				},
				from: dateParam("First extra payment on or after"),
				until: {
					type: "string",
					description: "Stop extra payments after YYYY-MM-DD or YYYY-MM."
				},
				oneTimeAmount: { type: "number" },
				oneTimeDate: dateParam("One-time payment date"),
				...feeParams
			},
			required: ["extraAmount"]
		}
	},
	{
		name: "solve_loan_goal",
		description: "Finds the amount needed for a goal: finish by a date (payoff_by), bring the installment down to a value (target_installment, one-time payment), or keep future interest under a value (max_future_interest). Answers \"how much extra per month to finish by 2030\".",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				goal: {
					type: "string",
					enum: [
						"payoff_by",
						"target_installment",
						"max_future_interest"
					]
				},
				targetDate: {
					type: "string",
					description: "For payoff_by: YYYY-MM-DD or YYYY-MM."
				},
				targetAmount: {
					type: "number",
					description: "For target_installment or max_future_interest."
				},
				method: {
					type: "string",
					enum: ["monthly_extra", "one_time"],
					description: "Default monthly_extra; target_installment always uses one_time."
				},
				date: dateParam("One-time payment date / first monthly extra")
			},
			required: ["goal"]
		}
	},
	{
		name: "simulate_rate_change",
		description: "What-if for a single new interest rate (variable rate change or refinancing): new installment, interest difference, payoff date; with refinanceFee also net saving and break-even months. keepInstallment keeps the current installment so the term changes instead. If the user also wants a future extra payment or a second rate change, use simulate_loan_scenario.",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				rate: {
					type: "number",
					description: "New annual rate in %, e.g. 7.5."
				},
				date: dateParam("Effective date"),
				keepInstallment: { type: "boolean" },
				refinanceFee: {
					type: "number",
					description: "One-time cost of refinancing."
				}
			},
			required: ["rate"]
		}
	},
	{
		name: "simulate_loan_scenario",
		description: "What-if that applies two or more future events in date order on one loan schedule: extra payments, recurring extras, and rate changes. Use whenever the user combines changes (e.g. prepay 200k in Feb 2027 then rate 10% from June 2028). Do not call simulate_extra_payment and simulate_rate_change separately for a combined question — each of those starts from the current loan, so the results cannot be added together.",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				events: {
					type: "array",
					description: "Future changes. Order does not matter; they are applied by date. Example: extra_payment 200000 on 2027-02, then rate_change 10 on 2028-06.",
					items: {
						type: "object",
						properties: {
							type: {
								type: "string",
								enum: [
									"extra_payment",
									"rate_change",
									"recurring_extra"
								]
							},
							date: dateParam("Event date"),
							amount: {
								type: "number",
								description: "For extra_payment, the extra amount. For recurring_extra, extra each time."
							},
							strategy: {
								type: "string",
								enum: ["reduce_term", "reduce_installment"],
								description: "For extra_payment. Omit to follow the top-level strategy."
							},
							rate: {
								type: "number",
								description: "For rate_change, new annual rate in %."
							},
							keepInstallment: {
								type: "boolean",
								description: "For rate_change: keep the installment in effect at that date so the term changes."
							},
							everyMonths: {
								type: "integer",
								description: "For recurring_extra. 1 = with every installment (default), 3 = quarterly, 12 = yearly."
							},
							until: {
								type: "string",
								description: "For recurring_extra: stop after YYYY-MM-DD or YYYY-MM."
							},
							...feeParams,
							refinanceFee: {
								type: "number",
								description: "One-time cost of this rate change / refinancing."
							}
						},
						required: ["type", "date"]
					}
				},
				strategy: {
					type: "string",
					enum: [
						"compare",
						"reduce_term",
						"reduce_installment"
					],
					description: "For extra payments that omit their own strategy. Default compare (both)."
				}
			},
			required: ["events"]
		}
	},
	{
		name: "get_amortization_schedule",
		description: "Schedule rows (installment, principal, interest, remaining) per payment or per year, plus milestones (25/50/75/100% principal repaid), the month principal starts to exceed interest, and the next installment split. Use for \"how much interest do I pay in 2027\" or \"how many installments are left\".",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				groupBy: {
					type: "string",
					enum: ["payment", "year"],
					description: "Default payment."
				},
				from: {
					type: "string",
					description: "YYYY-MM-DD or YYYY-MM. Without from/to only unpaid rows."
				},
				to: {
					type: "string",
					description: "YYYY-MM-DD or YYYY-MM."
				},
				limit: {
					type: "integer",
					description: "Max rows, default 50."
				}
			}
		}
	},
	{
		name: "get_loan_progress",
		description: "Loan progress at a date. progressPercent is the payment-progress bar on the loan page: money paid in installments divided by all installment money (fees excluded). It is not the count of installments. principalRepaidPercent is the share of principal repaid. The 25/50/75/100% dates under the bar on the loan page are principal milestones and match principalRepaidPercent, not progressPercent. targetPercent finds dates on progressPercent (the bar), not principal milestones. installmentsDueByDate / installmentsTotal is only a count and must not be presented as the bar. Use for \"what % will the bar show in May 2028\" or \"when does the bar reach 50%\".",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				date: {
					type: "string",
					description: "Date to evaluate: YYYY-MM-DD, YYYY-MM (end of that month) or YYYY (end of that year). Default today."
				},
				targetPercent: {
					type: "number",
					description: "Optional 1-100. Returns the date this progress % is reached."
				}
			}
		}
	},
	{
		name: "allocate_extra_payment",
		description: "Ranks the active loans by the benefit of putting the same extra amount into each: interest saved, months saved, installment drop. Use for \"which loan should I prepay\".",
		parameters: {
			type: "object",
			properties: {
				amount: { type: "number" },
				date: dateParam("Payment date")
			},
			required: ["amount"]
		}
	},
	{
		name: "compare_prepay_vs_invest",
		description: "Prepaying a loan vs investing the same money at a given annual return until the original payoff date, the break-even return, and the user's average monthly surplus (income - expenses) for affordability.",
		parameters: {
			type: "object",
			properties: {
				loan: loanParam,
				amount: { type: "number" },
				annualReturn: {
					type: "number",
					description: "Expected yearly return in %, e.g. deposit 5."
				},
				taxPercent: {
					type: "number",
					description: "Tax on investment gains in %. Default 0."
				},
				date: dateParam("Payment/investment date")
			},
			required: ["amount", "annualReturn"]
		}
	},
	{
		name: "simulate_debt_payoff_plan",
		description: "Multi-loan debt payoff simulator comparing Avalanche (highest interest rate first) vs Snowball (lowest remaining balance first) for a fixed monthly extra budget across all active loans, rolling freed installments into the next loan as each closes. Use for \"how should I pay off all my loans with X extra per month\" or \"avalanche vs snowball\".",
		parameters: {
			type: "object",
			properties: {
				monthlyExtraBudget: {
					type: "number",
					description: "Extra amount paid each month across all loans combined."
				},
				strategy: {
					type: "string",
					enum: [
						"compare",
						"avalanche",
						"snowball"
					],
					description: "Default compare (both avalanche and snowball)."
				},
				startDate: dateParam("Start extra payments on or after")
			},
			required: ["monthlyExtraBudget"]
		}
	}
];
var whole = (value) => Math.round(value);
var clampLimit$1 = (value, fallback, max) => {
	const n = Math.floor(Number(value));
	return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};
var fail = (error, extra = {}) => ({
	error,
	...extra
});
function resolveLoan(ctx, name, { activeOnly = true } = {}) {
	if (!ctx.loans.length) return { error: { loans: 0 } };
	const query = String(name || "").trim();
	let snapshot;
	if (!query) {
		const active = ctx.loans.filter((loan) => loan.status === "active");
		if (active.length === 1) snapshot = active[0];
		else if (ctx.loans.length === 1) snapshot = ctx.loans[0];
		else return { error: fail(`Name the loan. Available: ${ctx.loans.map((loan) => loan.name).join(", ")}`) };
	} else {
		const found = findLoans(ctx.loans, query);
		if (found.error || found.loans.length !== 1) return { error: fail(found.error || "Loan not found", { ...found.loans.length > 1 && { matches: found.loans.map((loan) => loan.name) } }) };
		snapshot = found.loans[0];
	}
	if (activeOnly && snapshot.status === "completed") return { error: fail(`${snapshot.name} is already paid off.`) };
	const source = ctx.loanSources.get(snapshot.id);
	const sim = source ? getLoanSimulator(source) : null;
	if (!sim) return { error: fail(`${snapshot.name} has no start/end date, cannot build its schedule.`) };
	return {
		snapshot,
		sim
	};
}
var isError = (value) => "error" in value;
/** YYYY-MM-DD as is; YYYY-MM becomes that month's installment date, or the 1st. */
function parseDate(sim, value, fallback) {
	if (value == null || value === "") return fallback;
	const text = String(value).trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
	if (/^\d{4}-\d{2}$/.test(text)) {
		const row = sim.baseline().rows.find((r) => !r.extra && r.date.startsWith(text));
		return row ? row.date : `${text}-01`;
	}
	return null;
}
var endOfPeriod = (value) => {
	if (value == null || value === "") return null;
	const text = String(value).trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
	if (/^\d{4}-\d{2}$/.test(text)) {
		const [y, m] = text.split("-").map(Number);
		return `${text}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
	}
	if (/^\d{4}$/.test(text)) return `${text}-12-31`;
	return null;
};
var startOfPeriod = (value) => {
	if (value == null || value === "") return null;
	const text = String(value).trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
	if (/^\d{4}-\d{2}$/.test(text)) return `${text}-01`;
	if (/^\d{4}$/.test(text)) return `${text}-01-01`;
	return null;
};
var feeOf = (args, amount) => {
	if (typeof args.feeAmount === "number" && args.feeAmount > 0) return args.feeAmount;
	if (typeof args.feePercent === "number" && args.feePercent > 0) return amount * args.feePercent / 100;
	return 0;
};
var summarize = (result, after) => {
	const next = after ? regularAfter(result, after) : nextRegular(result);
	return {
		payoffDate: result.payoffDate,
		installmentsLeft: result.regularLeft,
		nextInstallment: next ? whole(next.installment) : null,
		futureInterest: whole(result.futureInterest),
		lifetimeInterest: whole(result.totalInterest),
		...result.balloon > 0 && { principalLeftAtContractEnd: whole(result.balloon) }
	};
};
var timeSaved = (base, scenario) => ({
	monthsSaved: monthsBetween(scenario.payoffDate, base.payoffDate),
	daysSaved: daysBetween$1(scenario.payoffDate, base.payoffDate),
	installmentsSaved: base.regularLeft - scenario.regularLeft
});
var hypotheticalPaid = (result) => result.rows.filter((row) => row.hypothetical).reduce((sum, row) => sum + row.installment, 0);
var remainingNow = (sim) => {
	const firstUnpaid = sim.baseline().rows.find((row) => !row.paid);
	return firstUnpaid ? firstUnpaid.remaining + firstUnpaid.principal : 0;
};
var simulateExtraPayment = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan);
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const amount = Number(args.amount);
	if (!(amount > 0)) return fail("amount must be positive");
	const date = parseDate(sim, args.date, sim.defaultDate());
	if (!date) return fail("date must be YYYY-MM-DD or YYYY-MM");
	const strategy = String(args.strategy || "compare");
	const fee = feeOf(args, amount);
	const base = sim.baseline();
	const payment = {
		date,
		amount
	};
	const describe = (s) => {
		const result = sim.runExtra(payment, s);
		const applied = result.applied[0];
		const row = result.rows.find((r) => r.hypothetical && r.date === applied);
		const saved = base.totalInterest - result.totalInterest;
		const after = regularAfter(result, applied);
		const before = regularAfter(base, applied);
		return {
			applied,
			paysOffLoan: Boolean(row && row.remaining <= 1),
			amountApplied: row ? whole(row.installment) : 0,
			out: {
				...summarize(result, applied),
				interestSaved: whole(saved),
				...fee > 0 && { netSaving: whole(saved - fee) },
				...timeSaved(base, result),
				...s === "reduce_installment" && { installmentDrop: before && after ? whole(before.installment - after.installment) : null }
			}
		};
	};
	const results = (strategy === "reduce_term" || strategy === "reduce_installment" ? [strategy] : ["reduce_term", "reduce_installment"]).map((s) => [s, describe(s)]);
	const first = results[0][1];
	return {
		loan: snapshot.name,
		currentRate: snapshot.currentRate,
		amount: whole(amount),
		appliedOn: first.applied,
		...first.applied !== date && { note: "Moved one day after the scheduled installment, as banks apply it." },
		paysOffLoan: first.paysOffLoan,
		...first.paysOffLoan && { amountNeededToCloseLoan: first.amountApplied },
		...fee > 0 && { fee: whole(fee) },
		withoutExtraPayment: summarize(base, first.applied),
		...Object.fromEntries(results.map(([s, r]) => [s, r.out]))
	};
};
var extraPaymentsImpact = (ctx, args) => {
	if (!ctx.loans.length) return { loans: 0 };
	const includePlanned = args.includePlanned === true;
	let targets;
	if (args.loan) {
		const resolved = resolveLoan(ctx, args.loan, { activeOnly: false });
		if (isError(resolved)) return resolved.error;
		targets = [resolved];
	} else targets = ctx.loans.map((loan) => resolveLoan(ctx, loan.name, { activeOnly: false })).filter((r) => !isError(r));
	const loans = targets.map(({ snapshot, sim }) => {
		const actual = sim.run({ includePlanned });
		const engineExtras = new Set(actual.rows.filter((row) => row.extra).map((row) => `${row.date}|${whole(row.installment)}`));
		const isExtra = (item) => {
			const amount = Number(item.fpi);
			if (!(amount > 0) || !includePlanned && isPlannedItem(item)) return false;
			const key = `${String(item.fdt || "").slice(0, 10)}|${whole(amount)}`;
			return isEarlyPaymentFromApiItem(item) || engineExtras.has(key);
		};
		const extras = sim.source.items.filter(isExtra);
		if (!extras.length) return {
			loan: snapshot.name,
			extraPayments: 0
		};
		const without = sim.run({
			includePlanned,
			excludeItem: isExtra
		});
		const firstExtra = extras.map((item) => String(item.fdt || "").slice(0, 10)).sort()[0];
		const changesAfter = sim.source.items.some((item) => String(item.fdt || "").slice(0, 10) >= firstExtra && (item.fnra != null && item.fnra !== "" || item.fnp != null && item.fnp !== ""));
		const nowNext = nextRegular(actual);
		const withoutNext = nextRegular(without);
		let perPayment;
		if (args.perPayment !== false && extras.length <= 40) perPayment = extras.map((item) => {
			const run = sim.run({
				includePlanned,
				excludeItem: (i) => i === item
			});
			return [
				String(item.fdt || "").slice(0, 10),
				whole(Number(item.fpi)),
				whole(run.totalInterest - actual.totalInterest),
				monthsBetween(actual.payoffDate, run.payoffDate),
				isPlannedItem(item) ? "planned" : "paid"
			].join("|");
		}).sort().join("\n");
		const regularTotal = (r) => r.rows.filter((row) => !row.extra).length;
		return {
			loan: snapshot.name,
			status: snapshot.status,
			extraPayments: extras.length,
			totalExtraPaid: whole(extras.reduce((sum, item) => sum + Number(item.fpi), 0)),
			interestSaved: whole(without.totalInterest - actual.totalInterest),
			contractEnd: sim.endIso,
			payoffWithExtras: actual.payoffDate,
			payoffWithoutExtras: without.payoffDate,
			monthsSaved: monthsBetween(actual.payoffDate, without.payoffDate),
			daysSaved: daysBetween$1(actual.payoffDate, without.payoffDate),
			installmentsSaved: regularTotal(without) - regularTotal(actual),
			...snapshot.status !== "completed" && {
				nextInstallmentNow: nowNext ? whole(nowNext.installment) : null,
				nextInstallmentWithoutExtras: withoutNext ? whole(withoutNext.installment) : null
			},
			...perPayment && {
				perPaymentColumns: "date|amount|interest saved by this payment alone|months saved by it alone|status",
				perPayment
			},
			...changesAfter && { note: "There are installment/principal changes after the first extra payment; they are kept in both scenarios, so part of the benefit may show as a lower installment instead of a shorter term." }
		};
	});
	return {
		countsPlanned: includePlanned,
		loans: loans.filter((loan) => args.loan || loan.extraPayments),
		...!args.loan && loans.every((loan) => !loan.extraPayments) && { note: "No extra payments found." }
	};
};
function recurringPayments(sim, amount, everyMonths, from, until) {
	return sim.baseline().rows.filter((row) => !row.paid && !row.extra && row.date >= from && (!until || row.date <= until)).filter((_, index) => index % everyMonths === 0).map((row) => ({
		date: row.date,
		amount
	}));
}
/** Average income, expenses and surplus over the last complete months. */
function cashFlow(items) {
	if (!items.length) return null;
	const current = localToday().slice(0, 7);
	const first = items[items.length - 1].month;
	const byMonth = /* @__PURE__ */ new Map();
	for (const item of items) {
		const entry = byMonth.get(item.month) || {
			income: 0,
			expenses: 0
		};
		if (item.kind === "income") entry.income += item.amount;
		else entry.expenses += item.amount;
		byMonth.set(item.month, entry);
	}
	const average = (count) => {
		let income = 0;
		let expenses = 0;
		let months = 0;
		const [y, m] = current.split("-").map(Number);
		for (let i = 1; i <= count; i++) {
			const d = new Date(y, m - 1 - i, 1);
			const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
			if (key < first) break;
			const entry = byMonth.get(key);
			income += entry?.income || 0;
			expenses += entry?.expenses || 0;
			months++;
		}
		if (!months) return null;
		return {
			months,
			avgIncome: whole(income / months),
			avgExpenses: whole(expenses / months),
			avgSurplus: whole((income - expenses) / months)
		};
	};
	return {
		last3Months: average(3),
		last12Months: average(12)
	};
}
var simulateRecurringExtra = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan);
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const amount = Number(args.extraAmount);
	if (!(amount > 0)) return fail("extraAmount must be positive");
	const from = parseDate(sim, args.from, sim.defaultDate());
	const until = endOfPeriod(args.until);
	if (!from || args.until && !until) return fail("dates must be YYYY-MM-DD or YYYY-MM");
	const everyMonths = clampLimit$1(args.everyMonths, 1, 24);
	const payments = recurringPayments(sim, amount, everyMonths, from, until);
	const oneTime = Number(args.oneTimeAmount);
	if (oneTime > 0) {
		const date = parseDate(sim, args.oneTimeDate, from);
		if (!date) return fail("oneTimeDate must be YYYY-MM-DD or YYYY-MM");
		payments.unshift({
			date,
			amount: oneTime
		});
	}
	if (!payments.length) return fail("No installments left in that period.");
	const base = sim.baseline();
	const result = sim.run({ payments });
	const extraPaid = hypotheticalPaid(result);
	const saved = base.totalInterest - result.totalInterest;
	const fee = feeOf(args, extraPaid);
	const flow = cashFlow(ctx.items);
	return {
		loan: snapshot.name,
		extraAmount: whole(amount),
		everyMonths,
		firstExtraOn: result.applied[oneTime > 0 ? 1 : 0] || result.applied[0],
		...oneTime > 0 && {
			oneTimeAmount: whole(oneTime),
			oneTimeOn: result.applied[0]
		},
		extraPaymentsMade: result.rows.filter((row) => row.hypothetical).length,
		totalExtraPaid: whole(extraPaid),
		withoutExtra: summarize(base),
		withExtra: summarize(result),
		interestSaved: whole(saved),
		...fee > 0 && {
			fee: whole(fee),
			netSaving: whole(saved - fee)
		},
		...timeSaved(base, result),
		...flow?.last12Months && {
			monthlyExtraVsAvgSurplus12m: flow.last12Months.avgSurplus ? `${round(amount / everyMonths / flow.last12Months.avgSurplus * 100, 1)}%` : "n/a",
			cashFlow: flow
		}
	};
};
var solveLoanGoal = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan);
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const goal = String(args.goal || "");
	const method = goal === "target_installment" ? "one_time" : String(args.method || "monthly_extra");
	const date = parseDate(sim, args.date, sim.defaultDate());
	if (!date) return fail("date must be YYYY-MM-DD or YYYY-MM");
	const targetDate = endOfPeriod(args.targetDate);
	const targetAmount = Number(args.targetAmount);
	if (goal === "payoff_by" && !targetDate) return fail("payoff_by needs targetDate");
	if (goal !== "payoff_by" && !(targetAmount >= 0 && args.targetAmount != null)) return fail(`${goal} needs targetAmount`);
	if (![
		"payoff_by",
		"target_installment",
		"max_future_interest"
	].includes(goal)) return fail("goal must be payoff_by, target_installment or max_future_interest");
	const base = sim.baseline();
	const evaluate = (x) => {
		if (x <= 0) return base;
		if (method === "one_time") return sim.runExtra({
			date,
			amount: x
		}, goal === "target_installment" ? "reduce_installment" : "reduce_term");
		return sim.run({ payments: recurringPayments(sim, x, 1, date, null) });
	};
	const installmentOf = (result) => {
		const after = regularAfter(result, result.applied[0] || addDays(date, -1));
		return after ? after.installment : 0;
	};
	const met = (result) => {
		if (goal === "payoff_by") return result.payoffDate <= targetDate;
		if (goal === "target_installment") return installmentOf(result) <= targetAmount;
		return result.futureInterest <= targetAmount;
	};
	const current = {
		payoffDate: base.payoffDate,
		nextInstallment: installmentOf(base) ? whole(installmentOf(base)) : null,
		futureInterest: whole(base.futureInterest)
	};
	if (met(base)) return {
		loan: snapshot.name,
		goal,
		alreadyMet: true,
		current
	};
	let lo = 0;
	let hi = Math.max(1, remainingNow(sim));
	if (!met(evaluate(hi))) return {
		loan: snapshot.name,
		goal,
		feasible: false,
		current,
		note: method === "monthly_extra" ? "Not reachable even by paying the whole balance with the first extra payment (target date too early)." : "Not reachable with a single payment on that date."
	};
	for (let i = 0; i < 32 && hi - lo > 1; i++) {
		const mid = (lo + hi) / 2;
		if (met(evaluate(mid))) hi = mid;
		else lo = mid;
	}
	const step = hi > 1e3 ? 10 : 1;
	const required = Math.ceil(hi / step) * step;
	const result = evaluate(required);
	return {
		loan: snapshot.name,
		goal,
		method,
		feasible: true,
		requiredAmount: required,
		...method === "monthly_extra" && {
			meaning: "extra paid with every installment",
			totalExtraPaid: whole(hypotheticalPaid(result))
		},
		from: result.applied[0],
		current,
		withPlan: {
			payoffDate: result.payoffDate,
			nextInstallment: installmentOf(result) ? whole(installmentOf(result)) : null,
			futureInterest: whole(result.futureInterest)
		},
		interestSaved: whole(base.totalInterest - result.totalInterest),
		...timeSaved(base, result)
	};
};
var simulateRateChange = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan);
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const rate = Number(args.rate);
	if (!(rate >= 0) || args.rate == null) return fail("rate must be a number >= 0");
	const date = parseDate(sim, args.date, sim.defaultDate());
	if (!date) return fail("date must be YYYY-MM-DD or YYYY-MM");
	const keepInstallment = args.keepInstallment === true;
	const fee = Number(args.refinanceFee) > 0 ? Number(args.refinanceFee) : 0;
	const base = sim.baseline();
	const result = sim.run({ rateChange: {
		date,
		rate,
		keepInstallment
	} });
	const effective = result.rateDate || date;
	const before = regularAfter(base, effective);
	const after = regularAfter(result, effective);
	const interestChange = result.totalInterest - base.totalInterest;
	const monthlyChange = before && after ? after.installment - before.installment : 0;
	return {
		loan: snapshot.name,
		currentRate: snapshot.currentRate,
		newRate: rate,
		effectiveFrom: effective,
		keepInstallment,
		...!keepInstallment && { note: "Installment recalculated so the loan still ends on its current payoff date." },
		current: summarize(base, effective),
		withNewRate: summarize(result, effective),
		installmentChange: whole(monthlyChange),
		interestChange: whole(interestChange),
		...keepInstallment && { monthsChange: monthsBetween(base.payoffDate, result.payoffDate) },
		...fee > 0 && {
			refinanceFee: whole(fee),
			netSaving: whole(-interestChange - fee),
			breakEvenMonths: monthlyChange < 0 ? Math.ceil(fee / -monthlyChange) : null
		}
	};
};
var MAX_SCENARIO_EVENTS = 12;
var asEventList = (value) => {
	if (Array.isArray(value)) return value.filter((item) => item && typeof item === "object");
	if (value && typeof value === "object") return [value];
	return [];
};
var simulateLoanScenario = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan);
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const raw = asEventList(args.events);
	if (raw.length < 2) return fail("Need at least two events (e.g. an extra payment and a later rate change).");
	if (raw.length > MAX_SCENARIO_EVENTS) return fail(`At most ${MAX_SCENARIO_EVENTS} events in one scenario.`);
	const topStrategy = String(args.strategy || "compare");
	const parsed = [];
	for (const item of raw) {
		const type = String(item.type || "");
		if (type !== "extra_payment" && type !== "rate_change" && type !== "recurring_extra") return fail("Each event type must be extra_payment, rate_change or recurring_extra.");
		const date = parseDate(sim, item.date, sim.defaultDate());
		if (!date) return fail("dates must be YYYY-MM-DD or YYYY-MM");
		if (type === "extra_payment") {
			const amount = Number(item.amount);
			if (!(amount > 0)) return fail("extra_payment needs a positive amount");
			const strategy = item.strategy === "reduce_term" || item.strategy === "reduce_installment" ? item.strategy : topStrategy === "reduce_term" || topStrategy === "reduce_installment" ? topStrategy : void 0;
			parsed.push({
				event: {
					type,
					date,
					amount,
					strategy
				},
				fee: feeOf(item, amount)
			});
		} else if (type === "rate_change") {
			const rate = Number(item.rate);
			if (!(rate >= 0) || item.rate == null) return fail("rate_change needs rate >= 0");
			parsed.push({
				event: {
					type,
					date,
					rate,
					keepInstallment: item.keepInstallment === true
				},
				fee: Number(item.refinanceFee) > 0 ? Number(item.refinanceFee) : 0
			});
		} else {
			const amount = Number(item.amount ?? item.extraAmount);
			if (!(amount > 0)) return fail("recurring_extra needs a positive amount");
			const until = item.until ? endOfPeriod(item.until) : null;
			if (item.until && !until) return fail("until must be YYYY-MM-DD or YYYY-MM");
			parsed.push({
				event: {
					type,
					date,
					amount,
					everyMonths: clampLimit$1(item.everyMonths, 1, 24),
					until
				},
				fee: 0,
				recurringFeeArgs: item
			});
		}
	}
	const compare = parsed.some((item) => item.event.type === "extra_payment" && !item.event.strategy);
	const base = sim.baseline();
	const bind = (strategy) => parsed.map(({ event }) => event.type === "extra_payment" && !event.strategy ? {
		...event,
		strategy
	} : event);
	const describe = (events) => {
		const { result, steps } = sim.runSequence(events);
		const saved = base.totalInterest - result.totalInterest;
		const last = steps[steps.length - 1];
		const usedSteps = /* @__PURE__ */ new Set();
		const totalFee = parsed.reduce((sum, { event, fee, recurringFeeArgs }) => {
			if (!recurringFeeArgs) return sum + fee;
			const step = steps.find((s) => s.type === "recurring_extra" && !usedSteps.has(s) && s.date === event.date && s.amount === event.amount);
			if (!step) return sum;
			usedSteps.add(step);
			return sum + feeOf(recurringFeeArgs, (step.amount || 0) * (step.extraPaymentsMade || 0));
		}, 0);
		return {
			timeline: steps.map((step) => ({
				event: step.type,
				date: step.appliedOn || step.date,
				...step.amount != null && { amount: whole(step.amount) },
				...step.strategy && { strategy: step.strategy },
				...step.extraPaymentsMade != null && { extraPaymentsMade: step.extraPaymentsMade },
				...step.rate != null && {
					rate: step.rate,
					keepInstallment: step.keepInstallment
				},
				remaining: whole(step.remaining),
				nextInstallment: step.nextInstallment != null ? whole(step.nextInstallment) : null,
				payoffDate: step.payoffDate,
				futureInterest: whole(step.futureInterest)
			})),
			...summarize(result, last?.appliedOn || last?.date),
			interestSaved: whole(saved),
			...totalFee > 0 && {
				fees: whole(totalFee),
				netSaving: whole(saved - totalFee)
			},
			...timeSaved(base, result)
		};
	};
	const eventsSummary = parsed.map(({ event }) => {
		if (event.type === "extra_payment") return `extra_payment ${whole(event.amount || 0)} on ${event.date}`;
		if (event.type === "rate_change") return `rate_change ${event.rate}% on ${event.date}`;
		return `recurring_extra ${whole(event.amount || 0)} every ${event.everyMonths || 1}m from ${event.date}`;
	});
	return {
		loan: snapshot.name,
		currentRate: snapshot.currentRate,
		events: eventsSummary,
		appliedInDateOrder: true,
		withoutChanges: summarize(base),
		...compare ? {
			reduce_term: describe(bind("reduce_term")),
			reduce_installment: describe(bind("reduce_installment"))
		} : { withEvents: describe(parsed.map(({ event }) => event)) },
		note: "Events are applied in date order on one schedule. A later rate change uses the remaining principal after earlier extra payments."
	};
};
var amortizationSchedule = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan, { activeOnly: false });
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const base = sim.baseline();
	const from = startOfPeriod(args.from);
	const to = endOfPeriod(args.to);
	if (args.from && !from || args.to && !to) return fail("from/to must be YYYY, YYYY-MM or YYYY-MM-DD");
	const inRange = (date) => (!from || date >= from) && (!to || date <= to);
	const rows = base.rows.filter((row) => from || to ? inRange(row.date) : !row.paid);
	const limit = clampLimit$1(args.limit, AI_LIMITS.toolRowsDefault, AI_LIMITS.toolRowsMax);
	const regular = base.rows.filter((row) => !row.extra);
	const principal = snapshot.principal || (base.rows[0] ? base.rows[0].remaining + base.rows[0].principal : 0);
	const milestones = [
		25,
		50,
		75,
		100
	].map((percent) => {
		const row = base.rows.find((r) => r.remaining <= Math.max(1, principal * (1 - percent / 100)));
		return `${percent}%|${row ? row.date : "-"}|${row ? row.paid ? "reached" : "forecast" : "-"}`;
	});
	const crossover = regular.find((row) => row.principal >= row.interest);
	const next = nextRegular(base);
	let table;
	if (args.groupBy === "year") {
		const years = /* @__PURE__ */ new Map();
		for (const row of rows) {
			const key = row.date.slice(0, 4);
			const y = years.get(key) || {
				n: 0,
				inst: 0,
				p: 0,
				i: 0,
				fee: 0,
				paid: 0,
				end: 0
			};
			y.n++;
			y.inst += row.installment;
			y.p += row.principal;
			y.i += row.interest;
			y.fee += row.fee;
			if (row.paid) y.paid++;
			y.end = row.remaining;
			years.set(key, y);
		}
		table = {
			columns: "year|payments|paid total|principal|interest|fees|status|remaining at year end",
			rows: [...years.entries()].slice(0, limit).map(([year, y]) => [
				year,
				y.n,
				whole(y.inst),
				whole(y.p),
				whole(y.i),
				whole(y.fee),
				y.paid === y.n ? "paid" : y.paid ? "partly paid" : "forecast",
				whole(y.end)
			].join("|")).join("\n")
		};
	} else {
		const shown = rows.slice(0, limit);
		table = {
			matched: rows.length,
			truncated: rows.length > shown.length,
			columns: "date|installment|principal|interest|remaining|rate%|status",
			rows: shown.map((row) => [
				row.date,
				whole(row.installment),
				whole(row.principal),
				whole(row.interest),
				whole(row.remaining),
				row.rate,
				`${row.paid ? "paid" : "forecast"}${row.extra ? " extra" : ""}`
			].join("|")).join("\n")
		};
	}
	return {
		loan: snapshot.name,
		contractEnd: sim.endIso,
		projectedPayoff: base.payoffDate,
		installmentsLeft: base.regularLeft,
		interestPaidSoFar: whole(base.rows.filter((r) => r.paid).reduce((s, r) => s + r.interest, 0)),
		futureInterest: whole(base.futureInterest),
		lifetimeInterest: whole(base.totalInterest),
		...next && { nextInstallmentSplit: `${next.date}: ${whole(next.installment)} = principal ${whole(next.principal)} + interest ${whole(next.interest)} (${round(next.interest / next.installment * 100, 1)}% interest)` },
		principalExceedsInterestFrom: crossover ? `${crossover.date} (${crossover.paid ? "reached" : "forecast"})` : "never in the current schedule",
		milestonesColumns: "principal repaid|date|status",
		milestones: milestones.join("\n"),
		...table
	};
};
var loanProgress = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan, { activeOnly: false });
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const today = localToday();
	const asOf = args.date ? endOfPeriod(args.date) : today;
	if (!asOf) return fail("date must be YYYY, YYYY-MM or YYYY-MM-DD");
	const targetPercent = args.targetPercent == null ? null : Number(args.targetPercent);
	if (targetPercent != null && !(targetPercent > 0 && targetPercent <= 100)) return fail("targetPercent must be between 0 and 100");
	const base = sim.baseline();
	const rows = [...base.rows].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
	if (!rows.length) return fail(`${snapshot.name} has no schedule rows.`);
	const point = progressAtDate(sim, snapshot.status === "completed" ? "9999-12-31" : asOf, snapshot.principal);
	if (!point) return fail(`${snapshot.name} has no schedule rows.`);
	const total = rows.reduce((sum, row) => sum + row.installment, 0) + base.balloon;
	const clamp = (value) => Math.max(0, Math.min(100, value));
	const round1 = (value) => round(value, 2);
	let reached = null;
	if (targetPercent != null) {
		let paid = 0;
		for (const row of rows) {
			paid += row.installment;
			const progress = total > 0 ? clamp(paid / total * 100) : 0;
			if (progress + 1e-9 >= targetPercent) {
				reached = {
					date: row.date,
					progress: round1(progress)
				};
				break;
			}
		}
		if (!reached && rows.length) reached = {
			date: base.payoffDate,
			progress: 100
		};
	}
	return {
		loan: snapshot.name,
		status: snapshot.status,
		asOf,
		isFuture: asOf > today,
		progressPercent: point.progressPercent,
		principalRepaidPercent: point.principalRepaidPercent,
		remainingPrincipalAtDate: point.remainingPrincipal,
		remainingInterestAtDate: point.remainingInterest,
		dailyInterestAtDate: point.dailyInterest,
		rateAtDate: point.rate,
		installmentsDueByDate: point.installmentsDue,
		installmentsAlreadyPaid: point.installmentsAlreadyPaid,
		installmentsTotal: point.installmentsTotal,
		...snapshot.status === "active" && { progressOnLoanPageToday: snapshot.progress },
		contractEnd: sim.endIso,
		projectedPayoff: base.payoffDate,
		...reached && {
			targetPercent,
			targetReachedOn: reached.date
		},
		note: "progressPercent is the bar on the loan page: sum of installment amounts up to the date, divided by the sum of every installment amount (fees excluded). Do not equate it with installmentsDueByDate / installmentsTotal. principalRepaidPercent is principal repaid; the 25/50/75/100% dates on the loan page match it. A future date assumes every scheduled installment is paid on time, with no new rate change or extra payment beyond those already on the loan."
	};
};
var allocateExtraPayment = (ctx, args) => {
	const amount = Number(args.amount);
	if (!(amount > 0)) return fail("amount must be positive");
	const active = ctx.loans.filter((loan) => loan.status === "active");
	if (!active.length) return fail("No active loans.");
	const rows = active.map((loan) => resolveLoan(ctx, loan.name)).filter((r) => !isError(r)).map(({ snapshot, sim }) => {
		const date = parseDate(sim, args.date, sim.defaultDate()) || sim.defaultDate();
		const base = sim.baseline();
		const term = sim.runExtra({
			date,
			amount
		}, "reduce_term");
		const inst = sim.runExtra({
			date,
			amount
		}, "reduce_installment");
		const applied = term.applied[0];
		const before = regularAfter(base, applied);
		const after = regularAfter(inst, applied);
		const balance = remainingNow(sim);
		return {
			name: snapshot.name,
			rate: snapshot.currentRate,
			balance,
			termSaved: base.totalInterest - term.totalInterest,
			months: monthsBetween(term.payoffDate, base.payoffDate),
			instSaved: base.totalInterest - inst.totalInterest,
			drop: before && after ? before.installment - after.installment : 0,
			paysOff: amount >= balance
		};
	}).sort((a, b) => b.termSaved - a.termSaved);
	return {
		amount: whole(amount),
		columns: "loan|current rate%|remaining principal|interest saved (shorter term)|months saved|interest saved (lower installment)|installment drop|pays off loan",
		rows: rows.map((r) => [
			r.name,
			r.rate,
			whole(r.balance),
			whole(r.termSaved),
			r.months,
			whole(r.instSaved),
			whole(r.drop),
			r.paysOff ? "yes" : "no"
		].join("|")).join("\n"),
		bestForInterest: rows[0]?.name,
		bestForMonthlyCashFlow: [...rows].sort((a, b) => b.drop - a.drop)[0]?.name,
		highestRate: [...rows].sort((a, b) => b.rate - a.rate)[0]?.name,
		note: "Total interest saved favours long loans; the highest-rate loan gives the best saving per year. Mention both when they differ."
	};
};
var comparePrepayVsInvest = (ctx, args) => {
	const resolved = resolveLoan(ctx, args.loan);
	if (isError(resolved)) return resolved.error;
	const { snapshot, sim } = resolved;
	const amount = Number(args.amount);
	const annualReturn = Number(args.annualReturn);
	if (!(amount > 0)) return fail("amount must be positive");
	if (!Number.isFinite(annualReturn)) return fail("annualReturn must be a number");
	const tax = Math.min(100, Math.max(0, Number(args.taxPercent) || 0)) / 100;
	const date = parseDate(sim, args.date, sim.defaultDate());
	if (!date) return fail("date must be YYYY-MM-DD or YYYY-MM");
	const base = sim.baseline();
	const prepay = sim.runExtra({
		date,
		amount
	}, "reduce_term");
	const horizon = base.payoffDate;
	const horizonMonths = Math.max(0, monthsBetween(date, horizon));
	const freed = base.rows.filter((row) => !row.paid && !row.extra && row.date > prepay.payoffDate);
	const grow = (value, months, yearly) => {
		return value + (value * Math.pow(1 + yearly / 100 / 12, months) - value) * (1 - tax);
	};
	const prepayWealth = (yearly) => freed.reduce((sum, row) => sum + grow(row.installment, Math.max(0, monthsBetween(row.date, horizon)), yearly), 0);
	const investWealth = (yearly) => grow(amount, horizonMonths, yearly);
	let breakEven = null;
	if (prepayWealth(0) > investWealth(0) && prepayWealth(100) < investWealth(100)) {
		let lo = 0;
		let hi = 100;
		for (let i = 0; i < 40; i++) {
			const mid = (lo + hi) / 2;
			if (prepayWealth(mid) > investWealth(mid)) lo = mid;
			else hi = mid;
		}
		breakEven = round((lo + hi) / 2, 2);
	}
	const a = prepayWealth(annualReturn);
	const b = investWealth(annualReturn);
	return {
		loan: snapshot.name,
		loanRate: snapshot.currentRate,
		amount: whole(amount),
		annualReturn,
		taxPercent: tax * 100,
		horizon: `${date}..${horizon} (${horizonMonths} months, original payoff)`,
		prepay: {
			interestSaved: whole(base.totalInterest - prepay.totalInterest),
			newPayoffDate: prepay.payoffDate,
			monthsSaved: monthsBetween(prepay.payoffDate, horizon),
			wealthAtHorizon: whole(a),
			explanation: "freed installments invested at the same return after the loan closes"
		},
		invest: { wealthAtHorizon: whole(b) },
		better: a >= b ? "prepay" : "invest",
		difference: whole(Math.abs(a - b)),
		breakEvenReturnPercent: breakEven,
		cashFlow: cashFlow(ctx.items),
		caveat: "Prepaid money is no longer available; keep an emergency fund. Investment returns are not guaranteed."
	};
};
var simulateDebtPayoffPlan = (ctx, args) => {
	const monthlyExtraBudget = Number(args.monthlyExtraBudget);
	if (!(monthlyExtraBudget > 0)) return fail("monthlyExtraBudget must be positive");
	const active = ctx.loans.filter((loan) => loan.status === "active");
	if (!active.length) return fail("No active loans.");
	const resolvedLoans = active.map((loan) => resolveLoan(ctx, loan.name)).filter((r) => !isError(r)).map((r) => {
		const base = r.sim.baseline();
		const next = nextRegular(base);
		return {
			...r,
			base,
			balance: remainingNow(r.sim),
			regularInstallment: next ? next.installment : r.snapshot.nextInstallment || 0
		};
	}).filter((r) => r.balance > 0);
	if (!resolvedLoans.length) return fail("No active loans with a remaining balance.");
	const defaultStart = resolvedLoans.map((r) => r.sim.defaultDate()).sort()[0];
	const startDate = parseDate(resolvedLoans[0].sim, args.startDate, defaultStart);
	if (!startDate) return fail("startDate must be YYYY-MM-DD or YYYY-MM");
	const baselineInterest = resolvedLoans.reduce((s, r) => s + r.base.totalInterest, 0);
	const baselineDebtFree = resolvedLoans.map((r) => r.base.payoffDate).sort().pop();
	const runStrategy = (kind) => {
		const ordered = [...resolvedLoans].sort((a, b) => kind === "avalanche" ? b.snapshot.currentRate - a.snapshot.currentRate || a.balance - b.balance : a.balance - b.balance || b.snapshot.currentRate - a.snapshot.currentRate);
		let focusFrom = startDate;
		const freedPool = [];
		const results = [];
		for (let idx = 0; idx < ordered.length; idx += 1) {
			const item = ordered[idx];
			const unpaidDates = item.base.rows.filter((row) => !row.paid && !row.extra && row.date >= focusFrom).map((row) => row.date);
			let scenario = item.base;
			if (unpaidDates.length > 0) {
				const payments = unpaidDates.map((d) => {
					const rolled = freedPool.filter((f) => d > f.after).reduce((s, f) => s + f.amount, 0);
					return {
						date: d,
						amount: monthlyExtraBudget + rolled
					};
				});
				scenario = item.sim.run({ payments });
			}
			const interestSaved = item.base.totalInterest - scenario.totalInterest;
			results.push({
				rank: idx + 1,
				name: item.snapshot.name,
				rate: item.snapshot.currentRate,
				balance: item.balance,
				payoffDate: scenario.payoffDate,
				monthsSaved: monthsBetween(scenario.payoffDate, item.base.payoffDate),
				interestSaved,
				totalInterest: scenario.totalInterest,
				extraPaid: hypotheticalPaid(scenario)
			});
			if (item.regularInstallment > 0) freedPool.push({
				after: scenario.payoffDate,
				amount: item.regularInstallment
			});
			if (scenario.payoffDate >= focusFrom) focusFrom = addDays(scenario.payoffDate, 1);
		}
		const totalInterest = results.reduce((s, r) => s + r.totalInterest, 0);
		const totalSaved = baselineInterest - totalInterest;
		const debtFreeDate = results.map((r) => r.payoffDate).sort().pop();
		return {
			debtFreeDate,
			firstLoanPaidOffOn: results.map((r) => r.payoffDate).sort()[0],
			monthsSaved: monthsBetween(debtFreeDate, baselineDebtFree),
			totalInterest: whole(totalInterest),
			interestSaved: whole(totalSaved),
			totalExtraPaid: whole(results.reduce((s, r) => s + r.extraPaid, 0)),
			orderColumns: "rank|loan|rate%|startingBalance|payoffDate|monthsSaved|interestSaved",
			payoffOrder: results.map((r) => [
				r.rank,
				r.name,
				r.rate,
				whole(r.balance),
				r.payoffDate,
				r.monthsSaved,
				whole(r.interestSaved)
			].join("|")).join("\n")
		};
	};
	const requested = String(args.strategy || "compare");
	const out = Object.fromEntries((requested === "avalanche" || requested === "snowball" ? [requested] : ["avalanche", "snowball"]).map((s) => [s, runStrategy(s)]));
	const flow = cashFlow(ctx.items);
	const compareExtra = out.avalanche && out.snowball ? {
		betterForInterest: out.avalanche.interestSaved > out.snowball.interestSaved ? "avalanche" : out.snowball.interestSaved > out.avalanche.interestSaved ? "snowball" : "tie",
		interestDifference: Math.abs(out.avalanche.interestSaved - out.snowball.interestSaved),
		fasterFirstPayoff: out.snowball.firstLoanPaidOffOn < out.avalanche.firstLoanPaidOffOn ? "snowball" : out.avalanche.firstLoanPaidOffOn < out.snowball.firstLoanPaidOffOn ? "avalanche" : "tie"
	} : {};
	return {
		activeLoans: resolvedLoans.length,
		monthlyExtraBudget: whole(monthlyExtraBudget),
		startDate,
		withoutExtra: {
			debtFreeDate: baselineDebtFree,
			totalInterest: whole(baselineInterest)
		},
		...out,
		...compareExtra,
		...flow?.last12Months && {
			extraVsAvgSurplus12m: flow.last12Months.avgSurplus ? `${round(monthlyExtraBudget / flow.last12Months.avgSurplus * 100, 1)}%` : "n/a",
			cashFlow: flow
		},
		note: "Avalanche targets the highest interest rate first; Snowball targets the smallest balance first. When each loan closes, its freed regular installment rolls into the next target loan."
	};
};
var loanToolExecutors = {
	simulate_extra_payment: simulateExtraPayment,
	get_extra_payments_impact: extraPaymentsImpact,
	simulate_recurring_extra: simulateRecurringExtra,
	solve_loan_goal: solveLoanGoal,
	simulate_rate_change: simulateRateChange,
	simulate_loan_scenario: simulateLoanScenario,
	get_amortization_schedule: amortizationSchedule,
	get_loan_progress: loanProgress,
	allocate_extra_payment: allocateExtraPayment,
	compare_prepay_vs_invest: comparePrepayVsInvest,
	simulate_debt_payoff_plan: simulateDebtPayoffPlan
};
var LOAN_TOOL_LABELS = {
	simulate_extra_payment: "Simulating an extra payment",
	get_extra_payments_impact: "Measuring extra payments",
	simulate_recurring_extra: "Simulating extra payments",
	solve_loan_goal: "Solving the loan goal",
	simulate_rate_change: "Simulating a rate change",
	simulate_loan_scenario: "Simulating combined loan changes",
	get_amortization_schedule: "Reading the schedule",
	get_loan_progress: "Calculating loan progress",
	allocate_extra_payment: "Comparing loans",
	compare_prepay_vs_invest: "Comparing prepay and invest",
	simulate_debt_payoff_plan: "Simulating multi-loan payoff plan"
};
// src/ai/tools/planningTools.ts
init_model$4();
init_data();
init_expenseTools();
var MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
var familyEntries = (family) => [...family.categoryTotals.map((row) => ({
	month: row.month,
	kind: "expense",
	cat: row.category_id,
	amount: Number(row.total) || 0
})), ...family.incomeTotals.map((row) => ({
	month: row.month,
	kind: "income",
	cat: "",
	amount: Number(row.total) || 0
}))];
/** Rows of the requested scope, and how to label the result with it. */
var scopeOf = (ctx, args) => {
	if (args.scope !== "family") return {
		family: null,
		entries: ctx.items,
		wrap: (result) => ({
			scope: "personal",
			...result
		})
	};
	const family = requireFamily(ctx);
	if ("error" in family) return family;
	return {
		family,
		entries: familyEntries(family),
		wrap: (result) => withSource(family, {
			scope: "family (shared categories and shared income)",
			...result
		})
	};
};
var quantile = (values, q) => {
	const sorted = [...values].sort((a, b) => a - b);
	const position = (sorted.length - 1) * q;
	const low = Math.floor(position);
	const high = Math.ceil(position);
	return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
};
/** Average month with a 25th-75th percentile band that always contains it. */
var estimate = (values) => {
	const expected = mean(values);
	return {
		expected,
		low: Math.min(expected, quantile(values, .25)),
		high: Math.max(expected, quantile(values, .75))
	};
};
var plus = (value, amount) => ({
	expected: value.expected + amount,
	low: value.low + amount,
	high: value.high + amount
});
/** Completed months with records, oldest first, without a partial first month. */
var completedMonths = (entries, current) => {
	const past = entries.filter((e) => e.month < current);
	const months = [...new Set(past.map((e) => e.month))].sort();
	const firstDate = past.reduce((first, e) => e.date && (!first || e.date < first) ? e.date : first, "");
	return months.length > 1 && firstDate && Number(firstDate.slice(8, 10)) > 7 ? months.slice(1) : months;
};
var MAX_FORECAST_MONTHS = 36;
var MAX_PLANNED_EVENTS = 24;
var RECURRING_LOOKBACK = 36;
/** Scheduled unpaid loan installments per month (from simulator when available). */
var loanInstallmentsByMonth = (ctx, from, to, today) => {
	const byMonth = /* @__PURE__ */ new Map();
	for (const loan of ctx.loans) {
		if (loan.status !== "active") continue;
		const source = ctx.loanSources?.get(loan.id);
		const sim = source ? getLoanSimulator(source) : null;
		if (sim) {
			const base = sim.baseline();
			for (const row of base.rows) {
				if (row.paid || row.extra) continue;
				const m = row.date.slice(0, 7);
				if (m < from || m > to) continue;
				if (m === today.slice(0, 7) && row.date <= today) continue;
				byMonth.set(m, (byMonth.get(m) || 0) + row.installment);
			}
		} else if (loan.nextInstallment > 0) for (let m = from; m <= to; m = shiftMonth$1(m, 1)) {
			if (loan.projectedEnd && m > loan.projectedEnd.slice(0, 7)) break;
			byMonth.set(m, (byMonth.get(m) || 0) + loan.nextInstallment);
		}
	}
	return byMonth;
};
var getCashflowForecast = (ctx, args) => {
	const scope = scopeOf(ctx, args);
	if ("error" in scope) return scope;
	const { entries, family, wrap } = scope;
	const today = localToday();
	const current = today.slice(0, 7);
	const from = String(args.from || current);
	const to = String(args.to || (from > current ? from : current));
	if (!MONTH.test(from) || !MONTH.test(to)) return { error: "from and to must be YYYY-MM" };
	if (from > to) return { error: "from must be <= to" };
	if (from < current) return { error: "A forecast starts in the current month or later." };
	if (monthGap(from, to) >= MAX_FORECAST_MONTHS) return { error: `A forecast covers at most ${MAX_FORECAST_MONTHS} months.` };
	const extra = typeof args.extraExpense === "number" ? args.extraExpense : 0;
	if (extra < 0) return { error: "extraExpense must be positive." };
	const extraMonth = String(args.extraExpenseMonth || from);
	if (!MONTH.test(extraMonth) || extraMonth < from || extraMonth > to) return { error: "extraExpenseMonth must be a YYYY-MM inside the forecast." };
	const planned = [];
	if (Array.isArray(args.plannedEvents)) {
		if (args.plannedEvents.length > MAX_PLANNED_EVENTS) return { error: `At most ${MAX_PLANNED_EVENTS} plannedEvents are allowed.` };
		for (const raw of args.plannedEvents) {
			if (!raw || typeof raw !== "object") return { error: "Each planned event must be an object with month and amount." };
			const eventMonth = String(raw.month || "").slice(0, 7);
			const amount = Number(raw.amount);
			const kind = raw.kind === "income" ? "income" : "expense";
			if (!MONTH.test(eventMonth) || eventMonth < from || eventMonth > to) return { error: `plannedEvents month "${eventMonth}" must be a YYYY-MM inside ${from}..${to}.` };
			if (!(amount > 0)) return { error: "Each planned event amount must be positive." };
			planned.push({
				month: eventMonth,
				amount,
				kind,
				label: cell(String(raw.label || (kind === "income" ? "planned income" : "planned expense"))).slice(0, 60)
			});
		}
	}
	if (extra > 0) planned.push({
		month: extraMonth,
		amount: extra,
		kind: "expense",
		label: "extra expense"
	});
	const useSeasonality = args.useSeasonality === true;
	const includeLoanInstallments = args.includeLoanInstallments === true && !family;
	const months = completedMonths(entries, current).slice(-clampLimit$4(args.lookbackMonths, useSeasonality ? 36 : 12, 36));
	if (!months.length) return { error: "A forecast needs at least one completed month of records." };
	const fixed = family ? [] : findSubscriptions(ctx, RECURRING_LOOKBACK, 3).filter((s) => s.type === "fixed");
	const active = fixed.filter((s) => s.status !== "stopped");
	const recurringRows = fixed.flatMap((s) => s.items);
	const recurringIn = (month) => active.reduce((sum, s) => {
		let count = 0;
		for (let step = 0;; step += 1) {
			const due = addMonths(s.next, step * s.interval).slice(0, 7);
			if (due > month) break;
			if (due === month || due < current && month === current) count = 1;
		}
		return sum + count * s.current;
	}, 0);
	const day = today.slice(8, 10);
	const monthlyTotalsMap = (kind, afterToday) => {
		const totals = new Map(months.map((month) => [month, 0]));
		const add = (e, sign) => {
			const total = totals.get(e.month);
			if (total === void 0 || e.kind !== kind) return;
			if (afterToday && e.date && e.date.slice(8, 10) <= day) return;
			totals.set(e.month, total + sign * e.amount);
		};
		entries.forEach((e) => add(e, 1));
		recurringRows.forEach((e) => add(e, -1));
		return totals;
	};
	const incomeMap = monthlyTotalsMap("income", false);
	const expenseMap = monthlyTotalsMap("expense", false);
	const averages = {
		income: estimate([...incomeMap.values()]),
		expense: estimate([...expenseMap.values()])
	};
	let seasonalMonthsUsed = 0;
	const estimateForMonth = (kind, targetMonth) => {
		if (!useSeasonality) return averages[kind];
		const calMonth = targetMonth.slice(5, 7);
		const sameCalValues = [...(kind === "income" ? incomeMap : expenseMap).entries()].filter(([m]) => m.slice(5, 7) === calMonth).map(([, v]) => v);
		if (sameCalValues.length >= 2) {
			if (kind === "expense") seasonalMonthsUsed += 1;
			return estimate(sameCalValues);
		}
		return averages[kind];
	};
	/** What is still to come this month, on top of `recorded`. */
	const restOfMonth = (kind) => {
		const rows = entries.filter((e) => e.month === current && e.kind === kind);
		const amountOf = (list) => list.reduce((sum, e) => sum + e.amount, 0);
		const recorded = amountOf(rows.filter((e) => !e.date || e.date <= today));
		const plannedRows = amountOf(rows.filter((e) => e.date && e.date > today));
		const left = 1 - Number(day) / daysInMonth(current);
		let rest = {
			expected: 0,
			low: 0,
			high: 0
		};
		if (left > 0) {
			if (!family) rest = estimate([...monthlyTotalsMap(kind, true).values()]);
			else {
				const of = (value) => kind === "income" ? Math.max(0, value - recorded) : value * left;
				const month = estimateForMonth(kind, current);
				rest = {
					expected: of(month.expected),
					low: of(month.low),
					high: of(month.high)
				};
			}
		}
		if (kind === "expense") rest = plus(rest, recurringIn(current));
		return {
			recorded,
			rest: {
				expected: Math.max(rest.expected, plannedRows),
				low: Math.max(rest.low, plannedRows),
				high: Math.max(rest.high, plannedRows)
			}
		};
	};
	const loanSchedule = includeLoanInstallments ? loanInstallmentsByMonth(ctx, from, to, today) : /* @__PURE__ */ new Map();
	const hasHousingExpenses = includeLoanInstallments && entries.some((e) => e.kind === "expense" && e.cat === "6" && e.amount > 0);
	const start = typeof args.startingBalance === "number" ? args.startingBalance : null;
	const total = {
		income: 0,
		spent: 0,
		low: 0,
		high: 0
	};
	let cash = start ?? 0;
	let cashLow = start ?? 0;
	let lowest = 1e400;
	let lowestLow = 1e400;
	let lowestAll = 1e400;
	let lowestAllLow = 1e400;
	let recorded = null;
	const rows = [];
	for (let month = from; month <= to; month = shiftMonth$1(month, 1)) {
		const recurring = recurringIn(month);
		const loanDue = loanSchedule.get(month) || 0;
		let income = estimateForMonth("income", month);
		let spent = plus(estimateForMonth("expense", month), recurring);
		let done = 0;
		if (month === current) {
			const nowIncome = restOfMonth("income");
			const nowSpent = restOfMonth("expense");
			recorded = {
				income: nowIncome.recorded,
				spent: nowSpent.recorded
			};
			income = plus(nowIncome.rest, nowIncome.recorded);
			spent = plus(nowSpent.rest, nowSpent.recorded);
			done = nowIncome.recorded - nowSpent.recorded;
		}
		if (loanDue > 0) spent = plus(spent, loanDue);
		for (const ev of planned) {
			if (ev.month !== month) continue;
			if (ev.kind === "income") income = plus(income, ev.amount);
			else spent = plus(spent, ev.amount);
		}
		total.income += income.expected;
		total.spent += spent.expected;
		total.low += income.low - spent.high;
		total.high += income.high - spent.low;
		const counted = start === null ? 0 : done;
		cash += income.expected - spent.expected - counted;
		cashLow += income.low - spent.high - counted;
		lowestAll = Math.min(lowestAll, cash);
		lowestAllLow = Math.min(lowestAllLow, cashLow);
		if (!extra || month >= extraMonth) {
			lowest = Math.min(lowest, cash);
			lowestLow = Math.min(lowestLow, cashLow);
		}
		rows.push([
			month,
			round(income.expected),
			round(spent.expected),
			round(recurring + loanDue),
			round(spent.low),
			round(spent.high),
			round(income.expected - spent.expected),
			round(cash)
		].join("|"));
	}
	const installments = family ? 0 : ctx.loans.filter((loan) => loan.status === "active").reduce((sum, loan) => sum + loan.nextInstallment, 0);
	return wrap({
		from,
		to,
		expectedIncome: round(total.income),
		expectedSpent: round(total.spent),
		expectedNet: round(total.income - total.spent),
		netLow: round(total.low),
		netHigh: round(total.high),
		startingBalance: start,
		[start === null ? "cumulativeNetAtEnd" : "balanceAtEnd"]: round(cash),
		...recorded && {
			recordedIncomeThisMonth: round(recorded.income),
			recordedSpentThisMonth: round(recorded.spent)
		},
		...extra > 0 && { extraExpense: {
			amount: extra,
			month: extraMonth,
			lowestPointAfter: round(lowest),
			lowestPointAfterInBadCase: round(lowestLow),
			coveredExpected: lowest >= 0,
			coveredInBadCase: lowestLow >= 0
		} },
		...Array.isArray(args.plannedEvents) && args.plannedEvents.length > 0 && { plannedEventsSummary: {
			count: planned.length,
			totalPlannedExpenses: round(planned.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0)),
			totalPlannedIncome: round(planned.filter((e) => e.kind === "income").reduce((s, e) => s + e.amount, 0)),
			lowestPoint: round(lowestAll),
			lowestPointInBadCase: round(lowestAllLow),
			coveredExpected: lowestAll >= 0,
			coveredInBadCase: lowestAllLow >= 0
		} },
		...useSeasonality && {
			seasonalityApplied: seasonalMonthsUsed > 0,
			seasonalMonthsUsed
		},
		...includeLoanInstallments && {
			loanInstallmentsIncluded: true,
			totalLoanInstallmentsAdded: round([...loanSchedule.values()].reduce((s, v) => s + v, 0)),
			...hasHousingExpenses && { loanDoubleCountWarning: "Housing expenses exist in history. If you already log loan installments under Housing, adding includeLoanInstallments=true may count them twice." }
		},
		historyMonthsUsed: months.length,
		historyFrom: months[0],
		historyTo: months[months.length - 1],
		historyQuality: months.length >= 12 ? "good" : months.length >= 6 ? "limited" : "short",
		columns: `month|expectedIncome|expectedSpent|ofWhichRecurring|spentLow|spentHigh|expectedNet|${start === null ? "cumulativeNet" : "balance"}`,
		rows: rows.join("\n"),
		recurringColumns: "name|amount|cadence|nextExpected",
		recurring: active.map((s) => `${s.name}|${round(s.current)}|${s.cadence}|${s.next}`).join("\n"),
		...installments > 0 && { nextLoanInstallments: round(installments) },
		assumptions: `Fixed recurring payments are placed on their expected month at the current price; all other income and spending repeats ${useSeasonality && seasonalMonthsUsed > 0 ? "the same calendar month average from prior years where available (otherwise the history average)" : "the average of the history months"}. In the current month ofWhichRecurring is only what is still due. No inflation or unannounced salary change. ${includeLoanInstallments ? "Active loan scheduled installments were added to expectedSpent." : "Loan installments count only if they are recorded as expenses: nextLoanInstallments is shown for reference and is not added unless includeLoanInstallments=true."}`,
		note: start === null ? "The app stores no account balance. cumulativeNet starts at 0 and only shows how much the period adds or removes; for money left in the account, ask the user for the balance and pass startingBalance. Low/high are the 25th and 75th percentile of past months, not guarantees." : "startingBalance is the balance given by the user: as of today when the forecast starts in the current month, otherwise at the start of the first month. Low/high are the 25th and 75th percentile of past months, not guarantees."
	});
};
var INVESTMENT_ID = "13";
/** Share of months with spending from which a category counts as regular. */
var REGULAR_SHARE = .75;
var roundUp = (value) => {
	const step = value >= 1e3 ? 50 : 10;
	return Math.ceil(value / step - 1e-9) * step;
};
var computeCategoryRecommendations = (expenseEntries, months, family, only = "") => {
	const index = new Map(months.map((month, i) => [month, i]));
	const byCat = /* @__PURE__ */ new Map();
	for (const e of expenseEntries) {
		const i = index.get(e.month);
		if (i === void 0 || !categoryLabel(e.cat) || only && e.cat !== only) continue;
		const values = byCat.get(e.cat) || months.map(() => 0);
		values[i] += e.amount;
		byCat.set(e.cat, values);
	}
	return [...byCat.entries()].flatMap(([id, values]) => {
		const average = mean(values);
		if (average <= 0) return [];
		const regular = values.filter((v) => v > 0).length / values.length >= REGULAR_SHARE;
		const limit = roundUp(regular ? median(values) : average);
		const tight = id === INVESTMENT_ID ? limit : Math.min(limit, roundUp(regular ? quantile(values, .25) : average * .9));
		const goal = family?.goals.find((g) => g.category_id === id);
		return [{
			id,
			name: categoryLabel(id),
			average,
			recent: mean(values.slice(-3)),
			highest: Math.max(...values),
			type: regular ? "regular" : "irregular",
			limit,
			tight,
			saving: Math.max(0, average - tight),
			flexible: NON_ESSENTIAL_CATEGORY_IDS.has(id) && id !== INVESTMENT_ID,
			current: goal ? Number(goal.monthly_limit) || null : null
		}];
	});
};
var getCategoryBudgetRecommendations = (ctx, args) => {
	const scope = scopeOf(ctx, args);
	if ("error" in scope) return scope;
	const { family, wrap } = scope;
	const only = resolveCategoryArg(args.category);
	if (args.category && !only) return { error: `Unknown category "${String(args.category).slice(0, 40)}".` };
	if (only && family && !family.sharedCategoryIds.includes(only)) return { error: `${categoryLabel(only)} is not a shared category. Use scope=personal.` };
	const entries = scope.entries.filter((e) => e.kind === "expense");
	const months = completedMonths(entries, localToday().slice(0, 7)).slice(-clampLimit$4(args.lookbackMonths, 12, 36));
	if (!months.length) return { error: "Recommendations need at least one completed month of expenses." };
	const list = computeCategoryRecommendations(entries, months, family, only);
	if (!list.length) return { error: "No spending in this period for the requested category." };
	list.sort((a, b) => b.limit - a.limit);
	return wrap({
		historyMonthsUsed: months.length,
		historyFrom: months[0],
		historyTo: months[months.length - 1],
		recommendedMonthlyTotal: list.reduce((sum, c) => sum + c.limit, 0),
		averageMonthlyTotal: round(list.reduce((sum, c) => sum + c.average, 0)),
		columns: "category|type|average|last3MonthsAverage|highestMonth|recommendedMonthly|recommendedYearly|tighterMonthly|currentFamilyLimit",
		rows: list.map((c) => `${c.name}|${c.type}|${round(c.average)}|${round(c.recent)}|${round(c.highest)}|${c.limit}|${c.limit * 12}|${c.tight}|${c.current ?? "-"}`).join("\n"),
		savingsColumns: "category|monthlySavingAtTighterLimit|yearlySaving|flexible",
		savings: [...list].filter((c) => c.saving >= 1).sort((a, b) => Number(b.flexible) - Number(a.flexible) || b.saving - a.saving).map((c) => `${c.name}|${round(c.saving)}|${round(c.saving * 12)}|${c.flexible ? "yes" : "no"}`).join("\n"),
		note: "regular = spending in most months: recommended is the median month, tighter is a cheap month (25th percentile). irregular (travel, gifts): recommended is the average, so plan it as the yearly amount; tighter is 10% less. flexible = leisure, gifts and travel, the easiest to cut. Future price changes are not included. Nothing is saved: limits are set by the user in the app."
	});
};
var planSavingsGoal = (ctx, args) => {
	const scope = scopeOf(ctx, args);
	if ("error" in scope) return scope;
	const { entries, family, wrap } = scope;
	const targetAmount = Number(args.targetAmount);
	if (!(targetAmount > 0)) return { error: "targetAmount must be positive." };
	const currentSaved = typeof args.currentSaved === "number" ? args.currentSaved : 0;
	if (currentSaved < 0) return { error: "currentSaved must be >= 0." };
	const remaining = round(Math.max(0, targetAmount - currentSaved));
	if (remaining === 0) return wrap({
		targetAmount: round(targetAmount),
		currentSaved: round(currentSaved),
		remaining: 0,
		alreadyMet: true
	});
	const current = localToday().slice(0, 7);
	const rawTargetDate = args.targetDate ? String(args.targetDate).trim().slice(0, 7) : "";
	if (args.targetDate && !MONTH.test(rawTargetDate)) return { error: "targetDate must be YYYY-MM or YYYY-MM-DD." };
	if (rawTargetDate && rawTargetDate <= current) return { error: "targetDate must be after the current month." };
	const monthlySavingArg = args.monthlySaving != null ? Number(args.monthlySaving) : null;
	if (monthlySavingArg !== null && !(monthlySavingArg > 0)) return { error: "monthlySaving must be positive." };
	const months = completedMonths(entries, current).slice(-clampLimit$4(args.lookbackMonths, 12, 36));
	if (!months.length) return { error: "Planning a savings goal needs at least one completed month of records." };
	const monthSet = new Set(months);
	const pastRows = entries.filter((e) => monthSet.has(e.month));
	const avgIncome = pastRows.filter((e) => e.kind === "income").reduce((s, e) => s + e.amount, 0) / months.length;
	const avgSpent = pastRows.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0) / months.length;
	const avgSurplus = avgIncome - avgSpent;
	const cuts = computeCategoryRecommendations(entries.filter((e) => e.kind === "expense"), months, family).filter((c) => c.saving >= 1).sort((a, b) => Number(b.flexible) - Number(a.flexible) || b.saving - a.saving);
	const totalFlexibleCuts = cuts.filter((c) => c.flexible).reduce((s, c) => s + c.saving, 0);
	const totalAllCuts = cuts.reduce((s, c) => s + c.saving, 0);
	let monthsAvailable = null;
	let requiredMonthlySaving = null;
	let estimatedMonths = null;
	let estimatedCompletionMonth = null;
	let gapVsSurplus = null;
	let feasibleAtCurrentSurplus = null;
	let coveredWithFlexibleCuts = null;
	let coveredWithAllCuts = null;
	if (rawTargetDate) {
		monthsAvailable = monthGap(current, rawTargetDate);
		requiredMonthlySaving = round(remaining / Math.max(1, monthsAvailable));
		gapVsSurplus = round(requiredMonthlySaving - Math.max(0, avgSurplus));
		feasibleAtCurrentSurplus = avgSurplus >= requiredMonthlySaving;
		coveredWithFlexibleCuts = Math.max(0, avgSurplus) + totalFlexibleCuts >= requiredMonthlySaving;
		coveredWithAllCuts = Math.max(0, avgSurplus) + totalAllCuts >= requiredMonthlySaving;
	}
	const pace = monthlySavingArg ?? (avgSurplus > 0 ? avgSurplus : null);
	if (pace && pace > 0) {
		estimatedMonths = round(remaining / pace, 1);
		estimatedCompletionMonth = shiftMonth$1(current, Math.ceil(remaining / pace));
	}
	return wrap({
		targetAmount: round(targetAmount),
		currentSaved: round(currentSaved),
		remaining,
		...rawTargetDate && {
			targetDate: rawTargetDate,
			monthsAvailable,
			requiredMonthlySaving,
			gapVsCurrentSurplus: gapVsSurplus,
			feasibleAtCurrentSurplus,
			coveredWithFlexibleCuts,
			coveredWithAllCuts
		},
		...monthlySavingArg !== null && { plannedMonthlySaving: round(monthlySavingArg) },
		...estimatedMonths !== null && {
			estimatedMonthsAtPace: estimatedMonths,
			estimatedCompletionMonth,
			paceBasis: monthlySavingArg !== null ? "given monthlySaving" : "average monthly surplus"
		},
		historyMonthsUsed: months.length,
		avgMonthlyIncome: round(avgIncome),
		avgMonthlyExpenses: round(avgSpent),
		avgMonthlySurplus: round(avgSurplus),
		potentialFlexibleMonthlyCuts: round(totalFlexibleCuts),
		potentialTotalMonthlyCuts: round(totalAllCuts),
		cutCandidatesColumns: "category|currentAverage|tighterMonthly|monthlySaving|flexible",
		cutCandidates: cuts.slice(0, 10).map((c) => `${c.name}|${round(c.average)}|${c.tight}|${round(c.saving)}|${c.flexible ? "yes" : "no"}`).join("\n"),
		note: "Surplus is average monthly income minus expenses over completed months. Cut candidates come from tighter historical spending per category (flexible = leisure, gifts and travel)."
	});
};
var INCOME_CHANGE = .2;
var INCOME_WINDOW = 3;
var incomeEvents = (months, income) => {
	const changes = [];
	for (let i = INCOME_WINDOW; i + INCOME_WINDOW <= months.length; i++) {
		const before = mean(income.slice(i - INCOME_WINDOW, i));
		const after = mean(income.slice(i, i + INCOME_WINDOW));
		if (before > 0 && Math.abs(after - before) / before >= INCOME_CHANGE) changes.push({
			index: i,
			before,
			after
		});
	}
	const kept = [];
	for (const change of changes.sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before))) if (kept.every((k) => Math.abs(k.index - change.index) >= INCOME_WINDOW)) kept.push(change);
	return kept.map(({ index, before, after }) => ({
		date: months[index],
		type: after > before ? "income_up" : "income_down",
		detail: `monthly average ${round(before)} -> ${round(after)} (${round((after - before) / before * 100, 1)}%)`,
		impact: Math.abs(after - before) * INCOME_WINDOW
	}));
};
var spendingEvents = (months, spent, entries) => {
	const byMonth = /* @__PURE__ */ new Map();
	for (const e of entries) {
		if (e.kind !== "expense") continue;
		const cats = byMonth.get(e.month) || /* @__PURE__ */ new Map();
		cats.set(e.cat, (cats.get(e.cat) || 0) + e.amount);
		byMonth.set(e.month, cats);
	}
	return months.flatMap((month, i) => {
		const before = months.slice(Math.max(0, i - 12), i);
		if (before.length < 4) return [];
		const usual = median(spent.slice(i - before.length, i));
		const ratio = usual > 0 ? spent[i] / usual : 1;
		if (ratio < 1.5 && ratio > .5) return [];
		const high = ratio >= 1.5;
		const [driver] = [...byMonth.get(month) || []].map(([cat, amount]) => ({
			cat,
			over: amount - mean(before.map((m) => byMonth.get(m)?.get(cat) || 0))
		})).sort((a, b) => b.over - a.over);
		return [{
			date: month,
			type: high ? "high_spending" : "low_spending",
			detail: `${round(spent[i])} vs usual ${round(usual)}${high && driver ? `, mostly ${categoryName$1(driver.cat)} (+${round(driver.over)})` : ""}`,
			impact: Math.abs(spent[i] - usual)
		}];
	});
};
var loanEvents = (ctx) => [...ctx.loans.flatMap((loan) => [{
	date: loan.start,
	type: "loan_started",
	detail: `${loan.name}, principal ${loan.principal}, rate ${loan.rate}%`,
	impact: loan.principal
}, ...loan.status === "completed" ? [{
	date: ctx.loanPayments.find((p) => p.loanId === loan.id && !p.simulated)?.date || loan.end,
	type: "loan_completed",
	detail: loan.name,
	impact: loan.principal
}] : []]), ...ctx.loanPayments.filter((p) => !p.simulated).flatMap((p) => [
	...p.extra && p.installment > 0 ? [{
		date: p.date,
		type: "loan_extra_payment",
		detail: `${p.loan}, ${p.installment}`,
		impact: p.installment
	}] : [],
	...p.rate !== null ? [{
		date: p.date,
		type: "loan_rate_change",
		detail: `${p.loan}, ${p.rate}%`,
		impact: 0
	}] : [],
	...p.newPrincipal !== null ? [{
		date: p.date,
		type: "loan_new_principal",
		detail: `${p.loan}, ${p.newPrincipal}`,
		impact: p.newPrincipal
	}] : []
])];
var getFamilyFinancialTimeline = (ctx, args) => {
	const defaultScope = hasActiveFamilyMembership(ctx.family) ? "family" : "personal";
	const scope = scopeOf(ctx, { scope: args.scope === "personal" || args.scope === "family" ? args.scope : defaultScope });
	if ("error" in scope) return scope;
	const { entries, family, wrap } = scope;
	const today = localToday();
	const current = today.slice(0, 7);
	const first = [...entries.map((e) => e.month), ...ctx.items.map((i) => i.month)].filter((month) => month <= current).reduce((a, b) => b < a ? b : a, current);
	const from = String(args.from || first);
	const to = String(args.to || current);
	if (!MONTH.test(from) || !MONTH.test(to)) return { error: "from and to must be YYYY-MM" };
	if (from > to) return { error: "from must be <= to" };
	const complete = completedMonths(entries, current);
	const sumOf = (kind) => {
		const totals = /* @__PURE__ */ new Map();
		for (const e of entries) if (e.kind === kind) totals.set(e.month, (totals.get(e.month) || 0) + e.amount);
		return totals;
	};
	const income = sumOf("income");
	const spent = sumOf("expense");
	const incomeMonths = complete.slice(Math.max(0, complete.findIndex((m) => (income.get(m) || 0) > 0)));
	const ownExpenses = ctx.items.filter((i) => i.kind === "expense");
	const usualOwn = median([...new Set(ownExpenses.map((i) => i.month))].filter((m) => m < current).map((m) => sumAmounts(ownExpenses.filter((i) => i.month === m))));
	const threshold = typeof args.minAmount === "number" && args.minAmount > 0 ? args.minAmount : Math.max(1, usualOwn * .25);
	const all = [
		...incomeEvents(incomeMonths, incomeMonths.map((m) => income.get(m) || 0)),
		...spendingEvents(complete, complete.map((m) => spent.get(m) || 0), entries),
		...loanEvents(ctx),
		...ownExpenses.filter((i) => i.date <= today && i.amount >= threshold).map((i) => ({
			date: i.date,
			type: "large_purchase",
			detail: `${round(i.amount)}, ${categoryName$1(i.cat)}, ${visibleDescription(i.desc, ctx.shareDescriptions)}`,
			impact: i.amount
		}))
	].filter((e) => e.date && e.date.slice(0, 7) >= from && e.date.slice(0, 7) <= to);
	const limit = clampLimit$4(args.limit, 40, 150);
	const kept = [...all].sort((a, b) => b.impact - a.impact).slice(0, limit).sort((a, b) => a.date.localeCompare(b.date));
	const years = /* @__PURE__ */ new Map();
	for (const e of entries) {
		if (e.month < from || e.month > to) continue;
		const year = years.get(e.month.slice(0, 4)) || {
			income: 0,
			spent: 0
		};
		if (e.kind === "income") year.income += e.amount;
		else year.spent += e.amount;
		years.set(e.month.slice(0, 4), year);
	}
	return wrap({
		from,
		to,
		matched: all.length,
		truncated: all.length > kept.length,
		largePurchaseThreshold: round(threshold),
		yearColumns: family ? "year|sharedIncome|sharedSpend|difference" : "year|income|spent|saved",
		years: [...years.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([year, y]) => `${year}|${round(y.income)}|${round(y.spent)}|${round(y.income - y.spent)}`).join("\n"),
		columns: "date|type|detail|impact",
		rows: kept.map((e) => `${e.date}|${e.type}|${cell(e.detail)}|${round(e.impact)}`).join("\n"),
		note: family ? "Income changes and unusual months use the household totals (shared categories and shared income). Large purchases and loans are the user's own: single purchases of other members are private, so say the list is partial. impact ranks events within a type and is not comparable between a loan principal and a purchase. When truncated, the biggest events are kept." : "Chronology of the user's own financial events (income changes, unusual spending months, large purchases and loans). impact ranks events within a type and is not comparable between a loan principal and a purchase. When truncated, the biggest events are kept."
	});
};
var scopeProperty = {
	type: "string",
	enum: ["personal", "family"],
	description: "Default personal. Use family for \"we\" / \"our\" questions when the user is in a household; it covers shared categories and shared income."
};
var planningToolDeclarations = [
	{
		name: "get_cashflow_forecast",
		description: "Expected income, spending and money left until the end of the current month (default) or for future months, e.g. the next 6 months or from=2027-01 to=2027-12. Includes known recurring payments, a low-high range and the assumptions. Pass extraExpense or plannedEvents (multiple expenses/incomes) to test affordability, useSeasonality for same-month-of-year patterns, and includeLoanInstallments to add active loan schedules. The app stores no account balance, so for \"how much money will we have\" ask for it and pass startingBalance.",
		parameters: {
			type: "object",
			properties: {
				scope: scopeProperty,
				from: {
					type: "string",
					description: "First month YYYY-MM. Default current month."
				},
				to: {
					type: "string",
					description: "Last month YYYY-MM. Max 36 months."
				},
				startingBalance: {
					type: "number",
					description: "Money available today, only if the user gave it."
				},
				extraExpense: {
					type: "number",
					description: "Single one-off expense to test, e.g. 10000."
				},
				extraExpenseMonth: {
					type: "string",
					description: "Month of extraExpense YYYY-MM. Default first month."
				},
				plannedEvents: {
					type: "array",
					description: "Multiple planned future expenses or incomes to include in the forecast.",
					items: {
						type: "object",
						properties: {
							month: {
								type: "string",
								description: "YYYY-MM inside the forecast range."
							},
							amount: {
								type: "number",
								description: "Positive amount."
							},
							kind: {
								type: "string",
								enum: ["expense", "income"],
								description: "Default expense."
							},
							label: {
								type: "string",
								description: "Optional short label."
							}
						},
						required: ["month", "amount"]
					}
				},
				useSeasonality: {
					type: "boolean",
					description: "Use same calendar month averages from prior years when >=2 years exist. Default false."
				},
				includeLoanInstallments: {
					type: "boolean",
					description: "Personal scope only: add scheduled unpaid loan installments to expected spending. Default false."
				},
				lookbackMonths: {
					type: "integer",
					description: "Completed months the forecast is based on, default 12 (36 with seasonality), max 36."
				}
			}
		}
	},
	{
		name: "get_category_budget_recommendations",
		description: "Realistic monthly and yearly limits per category from real past spending, a tighter variant, and where money can be saved. Use for \"how much should we allocate for food\", \"a realistic travel budget for 2027\" and \"where can we cut\". For the status of current budgets use get_budget_status.",
		parameters: {
			type: "object",
			properties: {
				scope: scopeProperty,
				category: {
					type: "string",
					description: "Category id or name. Omit for all."
				},
				lookbackMonths: {
					type: "integer",
					description: "Completed months used, default 12, max 36. Use 24 or more for travel."
				}
			}
		}
	},
	{
		name: "get_family_financial_timeline",
		description: "Chronology of financial events: large purchases, loans started, completed, prepaid or repriced, income changes and months with unusual spending, plus totals per year. Supports scope=personal (user own finances) and scope=family (household shared finances; default when in a household). Use for \"how did my/our finances change since 2023\" and \"which events affected the budget most\".",
		parameters: {
			type: "object",
			properties: {
				scope: {
					type: "string",
					enum: ["personal", "family"],
					description: "Defaults to family when in a household, otherwise personal."
				},
				from: {
					type: "string",
					description: "First month YYYY-MM. Default: all history."
				},
				to: {
					type: "string",
					description: "Last month YYYY-MM. Default current month."
				},
				minAmount: {
					type: "number",
					description: "Minimum amount of a large purchase. Default 25% of a usual month."
				},
				limit: {
					type: "integer",
					description: "Max events, default 40, max 150."
				}
			}
		}
	},
	{
		name: "plan_savings_goal",
		description: "Plan a purchase or savings goal (\"save 100,000 for a car by 2027-12\" or \"how long to save 50,000 at 3,000/month\"): computes required monthly savings or ETA, compares against average monthly surplus, and lists concrete flexible category cuts to close any gap.",
		parameters: {
			type: "object",
			properties: {
				scope: scopeProperty,
				targetAmount: {
					type: "number",
					description: "Total target amount, positive."
				},
				targetDate: {
					type: "string",
					description: "Optional target month YYYY-MM or YYYY-MM-DD (must be after the current month)."
				},
				monthlySaving: {
					type: "number",
					description: "Optional planned monthly saving to compute ETA. Omit to use real average surplus."
				},
				currentSaved: {
					type: "number",
					description: "Money already set aside for this goal. Default 0."
				},
				lookbackMonths: {
					type: "integer",
					description: "Completed months used for surplus and cut candidates, default 12, max 36."
				}
			},
			required: ["targetAmount"]
		}
	}
];
/** Kept empty for compatibility; timeline now supports both personal and family scope. */
var familyPlanningToolDeclarations = [];
var planningToolExecutors = {
	get_cashflow_forecast: getCashflowForecast,
	get_category_budget_recommendations: getCategoryBudgetRecommendations,
	get_family_financial_timeline: getFamilyFinancialTimeline,
	plan_savings_goal: planSavingsGoal
};
var PLANNING_TOOL_LABELS = {
	get_cashflow_forecast: "Preparing the forecast",
	get_category_budget_recommendations: "Preparing budget recommendations",
	get_family_financial_timeline: "Building the timeline",
	plan_savings_goal: "Planning the savings goal"
};
// src/ai/tools/netWorthTools.ts
init_data();
var ASSET_COLUMNS = "name|kind|value";
var LOAN_COLUMNS = "name|status|remainingPrincipal|remainingInterest|totalLeft";
var FORMULA = "netWorth = assets - liabilities. assets = custom assets (+ emergency fund when Goals is enabled). liabilities = remaining principal of every unfinished loan (remaining interest is added only when the user enabled \"Include future interest\").";
/** Asset names are free text the user typed, so they follow the description-sharing setting. */
var assetName = (name, kind, share) => share ? name.replace(/\|/g, "/").replace(/\s+/g, " ") : kind;
var getNetWorth = (ctx, _args) => {
	if (!ctx.netWorthEnabled || !ctx.netWorth) return { error: "Net worth is disabled" };
	const snapshot = ctx.netWorth;
	const openLoans = snapshot.loans.filter((loan) => loan.remaining > 0);
	return {
		netWorth: snapshot.netWorth,
		assets: snapshot.assets,
		liabilities: snapshot.liabilities,
		emergencyFundIncluded: ctx.goalsEnabled,
		emergencyFund: ctx.goalsEnabled ? snapshot.emergencyFund : null,
		customAssetsTotal: snapshot.customAssetsTotal,
		customAssetCount: snapshot.customAssets.length,
		assetColumns: ASSET_COLUMNS,
		assetRows: snapshot.customAssets.map((asset) => `${assetName(asset.name, asset.kind, ctx.shareDescriptions)}|${asset.kind}|${round(asset.value)}`).join("\n"),
		openLoanCount: openLoans.length,
		loanColumns: LOAN_COLUMNS,
		loanRows: openLoans.map((loan) => `${loan.name.replace(/\|/g, "/")}|${loan.status}|${round(loan.principal)}|${round(loan.interest)}|${round(loan.remaining)}`).join("\n"),
		liabilitiesComplete: ctx.loansLoaded,
		formula: FORMULA,
		asOf: localToday()
	};
};
/** Short DATA SUMMARY block when Net Worth is enabled. */
var formatNetWorthSummary = (snapshot, options) => {
	const lines = ["NET WORTH", `${[
		`net worth ${round(snapshot.netWorth)}`,
		`assets ${round(snapshot.assets)} (${options.goalsEnabled ? `emergency fund ${round(snapshot.emergencyFund)}, ` : "emergency fund not counted because Goals is off, "}custom assets ${round(snapshot.customAssetsTotal)} in ${snapshot.customAssets.length} item${snapshot.customAssets.length === 1 ? "" : "s"})`,
		`liabilities ${round(snapshot.liabilities)} (${snapshot.includeFutureInterest ? "remaining loan principal + interest" : "remaining loan principal"})`
	].join("; ")}.`];
	if (!options.loansLoaded) lines.push("Loans are still loading, so liabilities may be incomplete.");
	lines.push("For the asset and loan breakdown, call get_net_worth. It matches the Net Worth page.");
	return lines.join("\n");
};
var netWorthToolDeclarations = [{
	name: "get_net_worth",
	description: "Net worth overview: net worth, total assets, total liabilities, the emergency fund (only when Goals is enabled), custom assets (property, vehicle, other) and the remaining principal and interest per open loan. Prefer this for \"what is my net worth\", \"what do I own vs owe\" or asset/liability questions.",
	parameters: {
		type: "object",
		properties: {}
	}
}];
var netWorthToolExecutors = { get_net_worth: getNetWorth };
var NET_WORTH_TOOL_LABELS = { get_net_worth: "Checking your net worth" };
new Set("AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VE VN YE ZM ZW VA PS".split(" "));
var add = (into, continent, codes) => {
	for (const cc of codes.split(" ")) into[cc] = continent;
};
var CONTINENT = {};
add(CONTINENT, "Europe", "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GE GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA UK VA XK");
add(CONTINENT, "Asia", "AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE");
add(CONTINENT, "Africa", "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW");
add(CONTINENT, "North America", "AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC TT US VC VG VI");
add(CONTINENT, "South America", "AR BO BR CL CO EC FK GF GY PE PY SR UY VE");
add(CONTINENT, "Oceania", "AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS");
add(CONTINENT, "Antarctica", "AQ GS HM TF");
var continentOf = (cc) => CONTINENT[cc];
// src/ai/tools/tripTools.ts
init_data();
init_geo();
init_model$2();
var tripExpenses = (items, tripId) => items.filter((i) => i.kind === "expense" && i.tripId === tripId);
var countryDisplay = (cc) => {
	const code = cc.trim().toUpperCase();
	if (!code) return "";
	const name = countryName(code, "en");
	return name && name !== code ? `${code}=${name}` : code;
};
/** Resolve a country filter (ISO-2 or country name) against an item's `country` code. */
var matchesCountryFilter = (itemCc, query) => {
	if (!itemCc) return false;
	const q = normalizeText(query);
	if (!q) return true;
	const code = itemCc.toUpperCase();
	if (normalizeText(code) === q) return true;
	const en = normalizeText(countryName(code, "en"));
	const ro = normalizeText(countryName(code, "ro"));
	return en === q || ro === q || en.includes(q) || ro.includes(q);
};
/** Resolve a trip filter (id or name substring) to matching trip ids. */
var resolveTripIds = (trips, query) => {
	const q = normalizeText(query);
	const out = /* @__PURE__ */ new Set();
	if (!q) return out;
	for (const trip of visibleTrips(trips)) if (normalizeText(trip.id) === q || normalizeText(trip.name) === q) out.add(trip.id);
	if (out.size > 0) return out;
	for (const trip of visibleTrips(trips)) if (normalizeText(trip.name).includes(q)) out.add(trip.id);
	return out;
};
/** Compact TRIPS section for DATA SUMMARY when trips + shareLocation are enabled. */
var formatTripsSummary = (trips, items, homeCountry) => {
	const list = visibleTrips(trips);
	const countries = /* @__PURE__ */ new Set();
	const cities = /* @__PURE__ */ new Set();
	const home = (homeCountry || "").trim().toUpperCase();
	for (const trip of list) for (const cc of trip.countries) if (cc && cc !== home) countries.add(cc);
	for (const item of items) {
		if (item.country && item.country !== home) countries.add(item.country);
		if (item.city && item.country && item.country !== home) cities.add(`${item.country}:${item.city}`);
	}
	const lines = ["TRIPS & PLACES (countries/cities only, no GPS):"];
	if (home) lines.push(`home_country: ${countryDisplay(home)}`);
	lines.push(`trips: ${list.length}, countries_visited: ${countries.size}, cities_visited: ${cities.size}`);
	if (list.length > 0) {
		lines.push("id|name|dates|countries|expenses|total|budget");
		for (const trip of list.slice(0, 20)) {
			const rows = tripExpenses(items, trip.id);
			const total = sumAmounts(rows);
			const dates = `${trip.start}..${trip.end ?? "ongoing"}`;
			const ccList = trip.countries.map(countryDisplay).join(",");
			lines.push(`${trip.id}|${trip.name}|${dates}|${ccList}|${rows.length}|${total}|${trip.budget ?? ""}`);
		}
	}
	return lines.join("\n");
};
var tripToolDeclarations = [
	{
		name: "list_trips",
		description: "Lists trips with dates, duration in days, countries, expense count, total spent, daily average and budget. Optional year or country filter. Never includes raw GPS coordinates.",
		parameters: {
			type: "object",
			properties: {
				year: {
					type: "string",
					description: "Optional 4-digit year, e.g. \"2026\"."
				},
				country: {
					type: "string",
					description: "Optional ISO-2 code or country name, e.g. \"RO\" or \"Italy\"."
				}
			}
		}
	},
	{
		name: "get_trip_summary",
		description: "Detailed breakdown of one trip by name or id: dates, spend window, total, per-day average, budget status, category split, cities visited and biggest expenses.",
		parameters: {
			type: "object",
			properties: { trip: {
				type: "string",
				description: "Trip name or id from TRIPS. Optional if there is only one trip."
			} }
		}
	},
	{
		name: "get_travel_places",
		description: "Overview of all visited countries and cities (no GPS coordinates): home country, countries visited, % of the world, continents, home vs abroad spending, and spend totals per country and per city. Optional year filter.",
		parameters: {
			type: "object",
			properties: {
				year: {
					type: "string",
					description: "Optional 4-digit year, e.g. \"2026\"."
				},
				includeHome: {
					type: "boolean",
					description: "Include home country in country/city tables. Defaults to true."
				}
			}
		}
	}
];
var listTrips = (ctx, args) => {
	if (!ctx.tripsEnabled) return { error: "Trips & Maps is disabled. The user can enable it in Profile -> Features." };
	let list = visibleTrips(ctx.trips || []);
	const year = args.year ? String(args.year).slice(0, 4) : "";
	const country = args.country ? String(args.country).trim() : "";
	if (year) list = list.filter((trip) => trip.start.startsWith(year) || (trip.end ? trip.end.startsWith(year) : false));
	if (country) list = list.filter((trip) => trip.countries.some((cc) => matchesCountryFilter(cc, country)));
	const rows = list.map((trip) => {
		const items = tripExpenses(ctx.items, trip.id);
		const total = sumAmounts(items);
		const days = tripDays(trip);
		const perDay = days > 0 ? round(total / days) : total;
		return [
			trip.id,
			trip.name,
			trip.start,
			trip.end ?? "ongoing",
			days,
			trip.countries.map(countryDisplay).join(","),
			items.length,
			total,
			perDay,
			trip.budget ?? ""
		].join("|");
	});
	const totalSpent = round(list.reduce((sum, trip) => sum + sumAmounts(tripExpenses(ctx.items, trip.id)), 0));
	return {
		count: list.length,
		totalSpent,
		...ctx.homeCountry ? { homeCountry: countryDisplay(ctx.homeCountry) } : {},
		columns: "id|name|start|end|days|countries|expenses|total|perDay|budget",
		rows: rows.join("\n")
	};
};
var getTripSummary = (ctx, args) => {
	if (!ctx.tripsEnabled) return { error: "Trips & Maps is disabled. The user can enable it in Profile -> Features." };
	const list = visibleTrips(ctx.trips || []);
	if (list.length === 0) return { trips: 0 };
	const query = String(args.trip || "").trim();
	let matched;
	if (!query) {
		if (list.length === 1) matched = [list[0]];
		else return {
			error: "Specify which trip you mean.",
			matches: list.map((t) => t.name)
		};
	} else {
		const ids = resolveTripIds(list, query);
		matched = list.filter((t) => ids.has(t.id));
		if (matched.length === 0) return {
			error: `No trip matched "${query}".`,
			available: list.map((t) => t.name)
		};
		if (matched.length > 1) return {
			error: `Multiple trips matched "${query}".`,
			matches: matched.map((t) => t.name)
		};
	}
	const trip = matched[0];
	const rows = tripExpenses(ctx.items, trip.id);
	const total = sumAmounts(rows);
	const days = tripDays(trip);
	const perDay = days > 0 ? round(total / days) : total;
	const byCat = /* @__PURE__ */ new Map();
	const byCity = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const catKey = `${row.cat}=${categoryLabel(row.cat)}`;
		const c = byCat.get(catKey) || {
			total: 0,
			count: 0
		};
		c.total += row.amount;
		c.count += 1;
		byCat.set(catKey, c);
		if (row.city) {
			const cityKey = row.country ? `${row.city} (${row.country})` : row.city;
			const g = byCity.get(cityKey) || {
				total: 0,
				count: 0
			};
			g.total += row.amount;
			g.count += 1;
			byCity.set(cityKey, g);
		}
	}
	const biggest = [...rows].sort((a, b) => b.amount - a.amount).slice(0, 8).map((r) => [
		r.date,
		round(r.amount),
		categoryLabel(r.cat),
		r.city || (r.country ? countryName(r.country, "en") : ""),
		visibleDescription(r.desc, ctx.shareDescriptions)
	].join("|")).join("\n");
	return {
		id: trip.id,
		name: trip.name,
		start: trip.start,
		end: trip.end ?? "ongoing",
		...trip.from ? { spendFrom: trip.from } : {},
		...trip.to ? { spendTo: trip.to } : {},
		days,
		countries: trip.countries.map(countryDisplay),
		expenseCount: rows.length,
		total,
		perDay,
		...trip.budget != null ? {
			budget: trip.budget,
			budgetRemaining: round(trip.budget - total),
			budgetUsedPercent: trip.budget > 0 ? round(total / trip.budget * 100, 1) : 0
		} : {},
		categoriesColumns: "category|total|count",
		categories: [...byCat.entries()].sort((a, b) => b[1].total - a[1].total).map(([k, v]) => `${k}|${round(v.total)}|${v.count}`).join("\n"),
		...byCity.size > 0 ? {
			citiesColumns: "city|total|count",
			cities: [...byCity.entries()].sort((a, b) => b[1].total - a[1].total).map(([k, v]) => `${k}|${round(v.total)}|${v.count}`).join("\n")
		} : {},
		biggestExpensesColumns: "date|amount|category|place|description",
		biggestExpenses: biggest
	};
};
var getTravelPlaces = (ctx, args) => {
	if (!ctx.tripsEnabled) return { error: "Trips & Maps is disabled. The user can enable it in Profile -> Features." };
	const year = args.year ? String(args.year).slice(0, 4) : "";
	const includeHome = args.includeHome !== false;
	const home = (ctx.homeCountry || "").trim().toUpperCase();
	let trips = visibleTrips(ctx.trips || []);
	if (year) trips = trips.filter((trip) => trip.start.startsWith(year) || (trip.end ? trip.end.startsWith(year) : false));
	const expenses = ctx.items.filter((item) => item.kind === "expense" && (!year || item.date.startsWith(year)));
	const byCountry = /* @__PURE__ */ new Map();
	const ensureCountry = (cc) => {
		const code = cc.trim().toUpperCase();
		let entry = byCountry.get(code);
		if (!entry) {
			entry = {
				trips: /* @__PURE__ */ new Set(),
				count: 0,
				total: 0,
				cities: /* @__PURE__ */ new Set()
			};
			byCountry.set(code, entry);
		}
		return entry;
	};
	for (const trip of trips) for (const cc of trip.countries) if (cc) ensureCountry(cc).trips.add(trip.id);
	const byCity = /* @__PURE__ */ new Map();
	let homeTotal = 0;
	let homeCount = 0;
	let abroadTotal = 0;
	let abroadCount = 0;
	let untaggedTotal = 0;
	let untaggedCount = 0;
	for (const item of expenses) {
		const cc = (item.country || "").trim().toUpperCase();
		if (!cc) {
			untaggedTotal += item.amount;
			untaggedCount += 1;
			continue;
		}
		if (home && cc === home) {
			homeTotal += item.amount;
			homeCount += 1;
		} else {
			abroadTotal += item.amount;
			abroadCount += 1;
		}
		const c = ensureCountry(cc);
		c.count += 1;
		c.total += item.amount;
		if (item.tripId) c.trips.add(item.tripId);
		if (item.city) {
			c.cities.add(item.city);
			const key = `${cc}:${normalizeText(item.city)}`;
			const existing = byCity.get(key) || {
				city: item.city,
				cc,
				count: 0,
				total: 0
			};
			existing.count += 1;
			existing.total += item.amount;
			byCity.set(key, existing);
		}
	}
	const abroadCountries = [...byCountry.keys()].filter((cc) => cc && cc !== home);
	const continents = [...new Set(abroadCountries.map((cc) => continentOf(cc)).filter(Boolean))].sort();
	const countryRows = [...byCountry.entries()].filter(([cc]) => includeHome || cc !== home).sort((a, b) => b[1].total - a[1].total || b[1].trips.size - a[1].trips.size).map(([cc, entry]) => [
		cc,
		countryName(cc, "en"),
		cc === home ? "yes" : "no",
		entry.trips.size,
		entry.count,
		round(entry.total),
		[...entry.cities].sort().slice(0, 8).join(", ")
	].join("|"));
	const cityRows = [...byCity.values()].filter((entry) => includeHome || entry.cc !== home).sort((a, b) => b.total - a.total || b.count - a.count).slice(0, 40).map((entry) => [
		entry.city,
		countryDisplay(entry.cc),
		entry.count,
		round(entry.total)
	].join("|"));
	const abroadCitiesCount = [...byCity.values()].filter((entry) => entry.cc !== home).length;
	return {
		...year ? { year } : {},
		...home ? { homeCountry: countryDisplay(home) } : {},
		tripsCount: trips.length,
		countriesVisitedAbroad: abroadCountries.length,
		percentOfWorld: round(abroadCountries.length / 195 * 100, 1),
		continentsVisited: continents,
		citiesVisitedAbroad: abroadCitiesCount,
		homeVsAbroad: {
			homeTotal: round(homeTotal),
			homeCount,
			abroadTotal: round(abroadTotal),
			abroadCount,
			untaggedTotal: round(untaggedTotal),
			untaggedCount
		},
		countriesColumns: "code|name|isHome|trips|expenses|total|cities",
		countries: countryRows.join("\n"),
		...cityRows.length > 0 ? {
			citiesColumns: "city|country|expenses|total",
			cities: cityRows.join("\n")
		} : {}
	};
};
var tripToolExecutors = {
	list_trips: listTrips,
	get_trip_summary: getTripSummary,
	get_travel_places: getTravelPlaces
};
var TRIP_TOOL_LABELS = {
	list_trips: "Reviewing trips",
	get_trip_summary: "Summarizing the trip",
	get_travel_places: "Checking visited places"
};
// src/ai/tools/definitions.ts
init_expenseTools();
init_familyTools();
var placeFilterProperties = {
	trip: {
		type: "string",
		description: "Trip id or name from TRIPS."
	},
	country: {
		type: "string",
		description: "ISO-2 country code or country name, e.g. \"RO\" or \"Italy\"."
	},
	city: {
		type: "string",
		description: "City name, case/diacritics-insensitive."
	}
};
var filterProperties = {
	kind: {
		type: "string",
		enum: [
			"expense",
			"income",
			"all"
		],
		description: "Default expense."
	},
	from: {
		type: "string",
		description: "Start date YYYY-MM-DD or YYYY-MM, inclusive."
	},
	to: {
		type: "string",
		description: "End date YYYY-MM-DD or YYYY-MM, inclusive."
	},
	categories: {
		type: "array",
		items: { type: "string" },
		description: "Category ids or names from CATEGORIES."
	},
	text: {
		type: "string",
		description: "Case/diacritics-insensitive substring of the description, e.g. \"kaufland\" or \"#lunch\"."
	},
	hashtags: {
		type: "array",
		items: { type: "string" },
		description: "Exact hashtag names (with or without #). Matches rows that carry any of these tags."
	},
	onlyRefunds: {
		type: "boolean",
		description: "Keep only negative-amount rows (refunds/reimbursements)."
	},
	minAmount: { type: "number" },
	maxAmount: { type: "number" }
};
var coreToolDeclarations = [
	{
		name: "aggregate",
		description: "Exact totals grouped by a dimension, with optional filters. Prefer this over query_transactions.",
		parameters: {
			type: "object",
			properties: {
				groupBy: {
					type: "string",
					enum: [
						"month",
						"year",
						"category",
						"description",
						"hashtag",
						"weekday",
						"day"
					]
				},
				...filterProperties,
				sort: {
					type: "string",
					enum: [
						"total_desc",
						"count_desc",
						"key_asc",
						"key_desc"
					]
				},
				limit: {
					type: "integer",
					description: "Max groups, default 60."
				}
			},
			required: ["groupBy"]
		}
	},
	{
		name: "query_transactions",
		description: "Individual records matching filters. Use only when single items are needed.",
		parameters: {
			type: "object",
			properties: {
				...filterProperties,
				sort: {
					type: "string",
					enum: [
						"date_desc",
						"date_asc",
						"amount_desc",
						"amount_asc"
					]
				},
				limit: {
					type: "integer",
					description: "Max rows, default 50."
				},
				offset: {
					type: "integer",
					description: "Skip the first N matching rows for pagination, default 0."
				},
				includeIds: {
					type: "boolean",
					description: "Add the row id, needed only to open a row with get_transaction_details."
				}
			}
		}
	},
	{
		name: "get_month_summary",
		description: "Totals, income by source, savings, per-category spend vs previous 3/12 month averages, same month last year comparison, biggest expenses and, for the current month, both recurring-aware and linear projections. Prefer this for month overviews that are not about budget caps. For \"am I on budget\" use get_budget_status instead.",
		parameters: {
			type: "object",
			properties: { month: {
				type: "string",
				description: "YYYY-MM"
			} },
			required: ["month"]
		}
	},
	{
		name: "compare_periods",
		description: "Compare two date ranges with absolute and % change, grouped by category, hashtag or merchant. Use kind=all for income, expenses and savings side by side. Supports optional category, text and hashtag filters.",
		parameters: {
			type: "object",
			properties: {
				aFrom: { type: "string" },
				aTo: { type: "string" },
				bFrom: { type: "string" },
				bTo: { type: "string" },
				kind: {
					type: "string",
					enum: [
						"expense",
						"income",
						"all"
					]
				},
				groupBy: {
					type: "string",
					enum: [
						"category",
						"hashtag",
						"merchant"
					],
					description: "Grouping dimension, default category."
				},
				categories: {
					type: "array",
					items: { type: "string" },
					description: "Optional category ids or names to restrict the comparison."
				},
				text: {
					type: "string",
					description: "Optional case/diacritics-insensitive substring filter."
				},
				hashtags: {
					type: "array",
					items: { type: "string" },
					description: "Optional exact hashtags to restrict the comparison."
				}
			},
			required: [
				"aFrom",
				"aTo",
				"bFrom",
				"bTo"
			]
		}
	},
	...expenseToolDeclarations,
	...budgetToolDeclarations,
	...insightToolDeclarations,
	...analyticsToolDeclarations,
	...planningToolDeclarations
];
var loanReadDeclarations = [
	{
		name: "list_loans",
		description: "Every loan plus its rate changes, payments, fees, principal changes and method changes. Same figures as the Loans page.",
		parameters: {
			type: "object",
			properties: {}
		}
	},
	{
		name: "get_loan_detail",
		description: "One loan: totals, current rate, interest saved by extra payments, the next unpaid schedule rows, and every rate change, payment or other event.",
		parameters: {
			type: "object",
			properties: { loan: {
				type: "string",
				description: "Loan name from LOANS. Optional when the user has a single loan."
			} }
		}
	},
	{
		name: "query_loan_payments",
		description: "Loan events: payments, fees, rate changes, new principal, new recurring installment and method changes. Optional loan name and date range. Planned rows are marked. Newest first.",
		parameters: {
			type: "object",
			properties: {
				loan: {
					type: "string",
					description: "Loan name. Omit for all loans."
				},
				from: {
					type: "string",
					description: "Start date YYYY-MM-DD or YYYY-MM, inclusive."
				},
				to: {
					type: "string",
					description: "End date YYYY-MM-DD or YYYY-MM, inclusive."
				},
				limit: {
					type: "integer",
					description: "Max rows, default 50."
				}
			}
		}
	}
];
[
	...coreToolDeclarations,
	...loanReadDeclarations,
	...loanToolDeclarations,
	...goalToolDeclarations,
	...netWorthToolDeclarations,
	...tripToolDeclarations,
	...familyToolDeclarations,
	...familyPlanningToolDeclarations
];
var withPlaceFilters = (list) => list.map((decl) => {
	if (decl.name === "aggregate") {
		const props = decl.parameters.properties || {};
		return {
			...decl,
			parameters: {
				...decl.parameters,
				properties: {
					...props,
					groupBy: {
						...props.groupBy,
						enum: [
							...props.groupBy.enum,
							"country",
							"city",
							"trip"
						]
					},
					...placeFilterProperties
				}
			}
		};
	}
	if (decl.name === "query_transactions") {
		const props = decl.parameters.properties || {};
		return {
			...decl,
			parameters: {
				...decl.parameters,
				properties: {
					...props,
					...placeFilterProperties
				}
			}
		};
	}
	return decl;
});
/** Skip loan/goals/net-worth/trips/family tools when disabled — fewer tokens, less model confusion. */
var getToolDeclarations = ({ loansEnabled = false, hasLoans, goalsEnabled, hasFamily = false, netWorthEnabled = false, tripsEnabled = false }) => {
	const allowTrips = tripsEnabled;
	let list = allowTrips ? withPlaceFilters(coreToolDeclarations) : [...coreToolDeclarations];
	if (loansEnabled && hasLoans) list = [
		...list,
		...loanReadDeclarations,
		...loanToolDeclarations
	];
	if (goalsEnabled) list = [...list, ...goalToolDeclarations];
	if (netWorthEnabled) list = [...list, ...netWorthToolDeclarations];
	if (allowTrips) list = [...list, ...tripToolDeclarations];
	if (hasFamily) list = [
		...list,
		...familyToolDeclarations,
		...familyPlanningToolDeclarations
	];
	return list;
};
// src/ai/tools/executors.ts
init_constants();
init_utils();
init_config();
init_data();
init_expenseTools();
init_familyTools();
init_geo();
var WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday"
];
var clampLimit = (value, fallback, max) => {
	const n = Math.floor(Number(value));
	return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};
var startOf = (value) => value && value.length === 7 ? `${value}-01` : value;
var endOf = (value) => value && value.length === 7 ? `${value}-31` : value;
var normalizeTagArg = (tag) => normalizeText(String(tag ?? "").replace(/^#+/, ""));
var applyFilters = (items, args, ctx) => {
	const kind = args.kind || "expense";
	const from = startOf(args.from);
	const to = endOf(args.to);
	const cats = Array.isArray(args.categories) ? args.categories.map((c) => resolveCategoryArg(c) || String(c)) : null;
	const text = args.text ? normalizeText(String(args.text)) : "";
	const hashtags = Array.isArray(args.hashtags) ? args.hashtags.map(normalizeTagArg).filter(Boolean) : null;
	const onlyRefunds = args.onlyRefunds === true;
	const min = typeof args.minAmount === "number" ? args.minAmount : null;
	const max = typeof args.maxAmount === "number" ? args.maxAmount : null;
	const allowPlaces = !!ctx?.tripsEnabled;
	const tripQuery = allowPlaces && args.trip ? String(args.trip).trim() : "";
	const tripIds = tripQuery ? resolveTripIds(ctx?.trips || [], tripQuery) : null;
	const countryQuery = allowPlaces && args.country ? String(args.country).trim() : "";
	const cityQuery = allowPlaces && args.city ? normalizeText(String(args.city)) : "";
	return items.filter((i) => {
		if (kind !== "all" && i.kind !== kind) return false;
		if (from && i.date < from) return false;
		if (to && i.date > to) return false;
		if (cats && !cats.includes(i.cat)) return false;
		if (text && !i.search.includes(text)) return false;
		if (hashtags && hashtags.length) {
			const itemTags = extractHashtags(i.desc).map((t) => normalizeText(t));
			if (!hashtags.some((wanted) => itemTags.includes(wanted))) return false;
		}
		if (onlyRefunds && !(i.amount < 0)) return false;
		if (min !== null && i.amount < min) return false;
		if (max !== null && i.amount > max) return false;
		if (tripQuery) {
			if (!i.tripId || !tripIds?.has(i.tripId) && normalizeText(i.tripId) !== normalizeText(tripQuery)) return false;
		}
		if (countryQuery && !matchesCountryFilter(i.country, countryQuery)) return false;
		if (cityQuery && (!i.city || !normalizeText(i.city).includes(cityQuery))) return false;
		return true;
	});
};
var formatRow = (i, share) => [
	i.date,
	round(i.amount),
	i.kind === "income" ? "income" : i.cat,
	visibleDescription(i.desc, share)
].join("|");
var formatLabeledRow = (i, share) => [
	i.date,
	round(i.amount),
	i.kind === "income" ? "income" : categoryLabel(i.cat),
	visibleDescription(i.desc, share)
].join("|");
var formatPlace = (i) => {
	if (i.city && i.country) return `${i.city}, ${i.country}`;
	if (i.city) return i.city;
	if (i.country) return i.country;
	return "";
};
var queryTransactions = (ctx, args) => {
	const { items, shareDescriptions } = ctx;
	const allowPlaces = !!ctx.tripsEnabled;
	if (!allowPlaces && (args.trip || args.country || args.city)) return { error: "Trips & Maps is disabled. The user can enable it in Profile -> Features." };
	const matched = applyFilters(items, args, ctx);
	const limit = clampLimit(args.limit, AI_LIMITS.toolRowsDefault, AI_LIMITS.toolRowsMax);
	const rawOffset = Math.floor(Number(args.offset));
	const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : 0;
	const sorted = [...matched];
	switch (args.sort) {
		case "date_asc":
			sorted.reverse();
			break;
		case "amount_desc":
			sorted.sort((a, b) => b.amount - a.amount);
			break;
		case "amount_asc": sorted.sort((a, b) => a.amount - b.amount);
	}
	const rows = sorted.slice(offset, offset + limit);
	const includePlace = allowPlaces && (Boolean(args.trip || args.country || args.city) || rows.some((i) => i.country || i.city));
	return {
		matched: matched.length,
		total: sumAmounts(matched),
		...offset > 0 && { offset },
		shown: rows.length,
		truncated: offset + rows.length < matched.length,
		columns: `date|amount|category id or income|description${includePlace ? "|place" : ""}${args.includeIds ? "|id" : ""}`,
		rows: rows.map((i) => formatRow(i, shareDescriptions) + (includePlace ? `|${formatPlace(i)}` : "") + (args.includeIds ? `|${i.id ?? ""}` : "")).join("\n")
	};
};
var groupKeys = (item, groupBy, tripNameById) => {
	switch (groupBy) {
		case "year": return [item.date.slice(0, 4)];
		case "category": return [item.kind === "income" ? "income" : `${item.cat}=${categoryLabel(item.cat)}`];
		case "description": return [item.search.replace(/\s*#.*$/, "").trim() || item.search || "(empty)"];
		case "hashtag": {
			const tags = extractHashtags(item.desc).map((t) => `#${normalizeText(t)}`);
			return tags.length ? tags : ["(no tag)"];
		}
		case "weekday": return [WEEKDAYS[(/* @__PURE__ */ new Date(`${item.date}T12:00:00`)).getDay()]];
		case "day": return [item.date];
		case "country": return [item.country ? `${item.country}=${countryName(item.country, "en")}` : "(no country)"];
		case "city": return [item.city ? item.country ? `${item.city} (${item.country})` : item.city : "(no city)"];
		case "trip": return [item.tripId ? tripNameById.get(item.tripId) || item.tripId : "(no trip)"];
		default: return [item.month];
	}
};
var aggregate = (ctx, args) => {
	const { items, shareDescriptions } = ctx;
	const groupBy = String(args.groupBy || "month");
	if (!!!ctx.tripsEnabled && (groupBy === "country" || groupBy === "city" || groupBy === "trip" || args.trip || args.country || args.city)) return { error: "Trips & Maps is disabled. The user can enable it in Profile -> Features." };
	if (groupBy === "description" && !shareDescriptions) return { error: "The user disabled sharing descriptions. Use hashtag or category instead." };
	const matched = applyFilters(items, args, ctx);
	const tripNameById = new Map((ctx.trips || []).map((t) => [t.id, t.name]));
	const groups = /* @__PURE__ */ new Map();
	for (const item of matched) for (const key of groupKeys(item, groupBy, tripNameById)) {
		const group = groups.get(key) || {
			total: 0,
			count: 0
		};
		group.total += item.amount;
		group.count++;
		groups.set(key, group);
	}
	const entries = [...groups.entries()];
	switch (args.sort) {
		case "count_desc":
			entries.sort((a, b) => b[1].count - a[1].count);
			break;
		case "key_asc":
			entries.sort((a, b) => a[0].localeCompare(b[0]));
			break;
		case "key_desc":
			entries.sort((a, b) => b[0].localeCompare(a[0]));
			break;
		default: entries.sort((a, b) => b[1].total - a[1].total);
	}
	const limit = clampLimit(args.limit, AI_LIMITS.toolGroupsDefault, AI_LIMITS.toolGroupsMax);
	return {
		matchedRecords: matched.length,
		total: sumAmounts(matched),
		groupCount: entries.length,
		truncated: entries.length > limit,
		columns: `${groupBy}|total|count|average`,
		rows: entries.slice(0, limit).map(([key, g]) => `${key}|${round(g.total)}|${g.count}|${round(g.total / g.count)}`).join("\n")
	};
};
var shiftMonth = (month, delta) => {
	const [y, m] = month.split("-").map(Number);
	const d = new Date(y, m - 1 + delta, 1);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
var pctDelta = (from, to) => from ? `${round((to - from) / Math.abs(from) * 100, 1)}%` : "n/a";
var monthSummary = (ctx, args) => {
	const { items, shareDescriptions } = ctx;
	const month = String(args.month || localToday().slice(0, 7)).slice(0, 7);
	if (!/^\d{4}-\d{2}$/.test(month)) return { error: "month must be YYYY-MM" };
	const firstMonth = items.length ? items[items.length - 1].month : month;
	const inMonth = items.filter((i) => i.month === month);
	const expenses = inMonth.filter((i) => i.kind === "expense");
	const incomeRows = inMonth.filter((i) => i.kind === "income");
	const spent = sumAmounts(expenses);
	const income = sumAmounts(incomeRows);
	const averageOfPrevious = (count) => {
		const months = [];
		for (let i = 1; i <= count; i++) {
			const m = shiftMonth(month, -i);
			if (m >= firstMonth) months.push(m);
		}
		const perCat = /* @__PURE__ */ new Map();
		let total = 0;
		for (const i of items) if (i.kind === "expense" && months.includes(i.month)) {
			total += i.amount;
			perCat.set(i.cat, (perCat.get(i.cat) || 0) + i.amount);
		}
		const n = months.length || 1;
		return {
			total: round(total / n),
			perCat: (cat) => round((perCat.get(cat) || 0) / n)
		};
	};
	const avg3 = averageOfPrevious(3);
	const avg12 = averageOfPrevious(12);
	const prevYearMonth = shiftMonth(month, -12);
	const prevYearItems = items.filter((i) => i.month === prevYearMonth);
	const hasPrevYear = prevYearItems.length > 0;
	const prevYearSpent = sumAmounts(prevYearItems.filter((i) => i.kind === "expense"));
	const prevYearIncome = sumAmounts(prevYearItems.filter((i) => i.kind === "income"));
	const incomeSources = /* @__PURE__ */ new Map();
	for (const row of incomeRows) {
		const tags = new Set(extractHashtags(row.desc).map((t) => `#${normalizeText(t)}`));
		for (const key of tags.size ? tags : ["(no tag)"]) {
			const cur = incomeSources.get(key) || {
				total: 0,
				count: 0
			};
			cur.total += row.amount;
			cur.count += 1;
			incomeSources.set(key, cur);
		}
	}
	const byCat = /* @__PURE__ */ new Map();
	for (const e of expenses) byCat.set(e.cat, (byCat.get(e.cat) || 0) + e.amount);
	const [y, m] = month.split("-").map(Number);
	const today = localToday();
	const daysInMonth = new Date(y, m, 0).getDate();
	const isCurrent = today.slice(0, 7) === month;
	const daysElapsed = isCurrent ? parseInt(today.slice(8, 10)) : daysInMonth;
	let currentProjection = {};
	if (isCurrent) {
		const linearProjection = round(spent / Math.max(daysElapsed, 1) * daysInMonth);
		const fixedSubs = findSubscriptions(ctx, 24, 3).filter((s) => s.type === "fixed" && s.status !== "stopped");
		const fixedPaidItems = /* @__PURE__ */ new Set();
		let fixedRemaining = 0;
		for (const sub of fixedSubs) {
			const paidThisMonth = sub.items.filter((i) => i.month === month);
			for (const paid of paidThisMonth) fixedPaidItems.add(paid);
			if (!paidThisMonth.length && sub.next) for (let step = 0; step < 3; step++) {
				const due = addMonths(sub.next, step * sub.interval).slice(0, 7);
				if (due > month) break;
				if (due === month || due < month) {
					fixedRemaining += sub.current;
					break;
				}
			}
		}
		const fixedPaid = sumAmounts([...fixedPaidItems]);
		const variableSpent = round(spent - fixedPaid);
		currentProjection = {
			daysElapsed,
			daysInMonth,
			linearProjection,
			projectedMonth: round(fixedPaid + fixedRemaining + variableSpent / Math.max(daysElapsed, 1) * daysInMonth),
			...fixedPaid > 0 || fixedRemaining > 0 ? {
				fixedRecurringPaid: fixedPaid,
				fixedRecurringRemaining: round(fixedRemaining)
			} : {}
		};
	}
	return {
		month: `${monthNames[m - 1]} ${y}`,
		spent,
		income,
		saved: round(income - spent),
		expenseCount: expenses.length,
		avgSpentPrev3Months: avg3.total,
		avgSpentPrev12Months: avg12.total,
		...hasPrevYear && { sameMonthLastYear: {
			month: prevYearMonth,
			spent: prevYearSpent,
			income: prevYearIncome,
			saved: round(prevYearIncome - prevYearSpent),
			spentChange: round(spent - prevYearSpent),
			spentChangePct: pctDelta(prevYearSpent, spent)
		} },
		...currentProjection,
		...incomeRows.length > 0 && {
			incomeSourcesColumns: "source|total|count",
			incomeSources: [...incomeSources.entries()].sort((a, b) => b[1].total - a[1].total).map(([source, s]) => `${source}|${round(s.total)}|${s.count}`).join("\n")
		},
		categoriesColumns: "category|spent|avgPrev3|avgPrev12",
		categories: [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([cat, total]) => `${cat}=${categoryLabel(cat)}|${round(total)}|${avg3.perCat(cat)}|${avg12.perCat(cat)}`).join("\n"),
		biggestExpensesColumns: "date|amount|category|description",
		biggestExpenses: [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 5).map((i) => formatLabeledRow(i, shareDescriptions)).join("\n")
	};
};
var compareGroupKeys = (item, groupBy) => {
	if (groupBy === "hashtag") {
		const tags = extractHashtags(item.desc).map((t) => `#${normalizeText(t)}`);
		return tags.length ? tags : ["(no tag)"];
	}
	if (groupBy === "merchant") {
		const ref = merchantOf(item);
		return [ref ? ref.key : "(unidentified)"];
	}
	return [item.kind === "income" ? "income" : `${item.cat}=${categoryLabel(item.cat)}`];
};
var comparePeriods = ({ items, shareDescriptions }, args) => {
	const kind = args.kind === "income" || args.kind === "all" ? args.kind : "expense";
	const groupBy = args.groupBy === "hashtag" || args.groupBy === "merchant" ? args.groupBy : "category";
	if (groupBy === "merchant" && !shareDescriptions) return { error: "The user disabled sharing descriptions. Use category or hashtag instead." };
	const sharedFilters = {
		...args.categories && { categories: args.categories },
		...args.text && { text: args.text },
		...args.hashtags && { hashtags: args.hashtags }
	};
	const a = applyFilters(items, {
		kind,
		from: args.aFrom,
		to: args.aTo,
		...sharedFilters
	});
	const b = applyFilters(items, {
		kind,
		from: args.bFrom,
		to: args.bTo,
		...sharedFilters
	});
	const totals = /* @__PURE__ */ new Map();
	const add = (item, period) => {
		for (const key of compareGroupKeys(item, groupBy)) {
			const entry = totals.get(key) || {
				a: 0,
				b: 0
			};
			entry[period] += item.amount;
			totals.set(key, entry);
		}
	};
	const rowsA = kind === "all" ? a.filter((i) => i.kind === "expense") : a;
	const rowsB = kind === "all" ? b.filter((i) => i.kind === "expense") : b;
	rowsA.forEach((item) => add(item, "a"));
	rowsB.forEach((item) => add(item, "b"));
	const breakdownRows = [...totals.entries()].sort((x, y) => Math.abs(y[1].b - y[1].a) - Math.abs(x[1].b - x[1].a)).map(([key, v]) => `${key}|${round(v.a)}|${round(v.b)}|${round(v.b - v.a)}|${pctDelta(v.a, v.b)}`).join("\n");
	if (kind === "all") {
		const spentA = sumAmounts(rowsA);
		const spentB = sumAmounts(rowsB);
		const incomeA = sumAmounts(a.filter((i) => i.kind === "income"));
		const incomeB = sumAmounts(b.filter((i) => i.kind === "income"));
		const savedA = round(incomeA - spentA);
		const savedB = round(incomeB - spentB);
		return {
			periodA: `${args.aFrom}..${args.aTo}`,
			periodB: `${args.bFrom}..${args.bTo}`,
			kind: "all",
			spentA,
			spentB,
			spentChange: round(spentB - spentA),
			spentChangePct: pctDelta(spentA, spentB),
			incomeA,
			incomeB,
			incomeChange: round(incomeB - incomeA),
			incomeChangePct: pctDelta(incomeA, incomeB),
			savedA,
			savedB,
			savedChange: round(savedB - savedA),
			savedChangePct: pctDelta(savedA, savedB),
			columns: `${groupBy}|A|B|B-A|change%`,
			rows: breakdownRows
		};
	}
	const totalA = sumAmounts(a);
	const totalB = sumAmounts(b);
	return {
		periodA: `${args.aFrom}..${args.aTo}`,
		periodB: `${args.bFrom}..${args.bTo}`,
		totalA,
		totalB,
		change: round(totalB - totalA),
		changePct: pctDelta(totalA, totalB),
		columns: `${groupBy}|A|B|B-A|change%`,
		rows: breakdownRows
	};
};
var loanDetail = (ctx, args) => {
	if (!ctx.loans.length) return { loans: 0 };
	const found = findLoans(ctx.loans, String(args.loan || ""));
	if (found.error && !found.loans.length) return { error: found.error };
	if (found.error && found.loans.length > 1) return {
		error: found.error,
		matches: found.loans.map((loan) => loan.name)
	};
	const loan = found.loans[0];
	return {
		name: loan.name,
		status: loan.status,
		start: loan.start,
		end: loan.end,
		principal: loan.principal,
		initialRate: loan.rate,
		currentRate: loan.currentRate,
		method: loan.method,
		paymentDay: loan.paymentDay || null,
		initialFee: loan.initialFee,
		firstPayment: loan.firstPayment || null,
		paid: loan.paid,
		remainingPrincipal: loan.remainingPrincipal,
		interestPaid: loan.interestPaid,
		unpaidInterest: loan.unpaidInterest,
		feesPaid: loan.fees,
		progressPercent: loan.progress,
		nextDate: loan.nextDate || null,
		nextInstallment: loan.nextInstallment || null,
		interestSavedByExtraPayments: loan.interestSaved,
		projectedPayoff: loan.projectedEnd || null,
		monthsAheadOfContract: loan.monthsAheadOfContract,
		upcomingColumns: "date|installment|principal|interest|remaining principal",
		upcoming: loan.upcoming.map((row) => `${row.date}|${row.installment}|${row.principal}|${row.interest}|${row.remaining}`).join("\n"),
		eventsColumns: LOAN_EVENT_COLUMNS,
		events: ctx.loanPayments.filter((payment) => payment.loanId === loan.id).slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).map(formatLoanEvent).join("\n")
	};
};
var queryLoanPayments = (ctx, args) => {
	if (!ctx.loans.length) return { loans: 0 };
	let rows = ctx.loanPayments;
	if (args.loan) {
		const found = findLoans(ctx.loans, String(args.loan));
		if (found.error && found.loans.length !== 1) return found.loans.length ? {
			error: found.error,
			matches: found.loans.map((loan) => loan.name)
		} : { error: found.error };
		const ids = new Set(found.loans.map((loan) => loan.id));
		rows = rows.filter((payment) => ids.has(payment.loanId));
	}
	const from = startOf(args.from);
	const to = endOf(args.to);
	rows = rows.filter((payment) => (!from || payment.date >= from) && (!to || payment.date <= to)).slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
	const limit = clampLimit(args.limit, AI_LIMITS.toolRowsDefault, AI_LIMITS.toolRowsMax);
	const shown = rows.slice(0, limit);
	return {
		matched: rows.length,
		total: round(rows.reduce((sum, payment) => sum + payment.installment + payment.fee, 0)),
		shown: shown.length,
		truncated: rows.length > shown.length,
		columns: LOAN_EVENT_COLUMNS,
		rows: shown.map(formatLoanEvent).join("\n")
	};
};
var executors = {
	query_transactions: queryTransactions,
	aggregate,
	get_month_summary: monthSummary,
	compare_periods: comparePeriods,
	list_loans: (ctx) => ctx.loans.length ? { summary: formatLoansSummary(ctx.loans, ctx.loanPayments) } : { loans: 0 },
	get_loan_detail: loanDetail,
	query_loan_payments: queryLoanPayments,
	...expenseToolExecutors,
	...budgetToolExecutors,
	...insightToolExecutors,
	...analyticsToolExecutors,
	...planningToolExecutors,
	...loanToolExecutors,
	...goalToolExecutors,
	...netWorthToolExecutors,
	...tripToolExecutors,
	...familyToolExecutors
};
var executeTool = async (name, args, ctx) => {
	const executor = executors[name];
	if (!executor) return { error: `Unknown tool ${name}` };
	try {
		return await executor(ctx, args || {});
	} catch (error) {
		return { error: error.message };
	}
};
({
	...EXPENSE_TOOL_LABELS,
	...BUDGET_TOOL_LABELS,
	...INSIGHT_TOOL_LABELS,
	...ANALYTICS_TOOL_LABELS,
	...PLANNING_TOOL_LABELS,
	...LOAN_TOOL_LABELS,
	...GOAL_TOOL_LABELS,
	...NET_WORTH_TOOL_LABELS,
	...TRIP_TOOL_LABELS,
	...FAMILY_TOOL_LABELS
});
// src/features/netWorth/loanLiabilities.ts
init_mappers();
init_utils();
var roundWhole = (value) => Math.round(value);
var paymentsForLoan = (loanId, payments) => {
	return (payments || []).find((item) => item.loanId === loanId)?.data || [];
};
/** Actual (non-simulated) installment total paid — same rule as Loan detail. */
var sumInstallmentsPaid = (items) => {
	let sum = 0;
	for (const item of items) {
		if (Number(item.fisp ?? 0) !== 0) continue;
		sum += parseFloat(String(item.fpi ?? "0")) || 0;
	}
	return sum;
};
var liability = (input) => {
	const principal = roundWhole(Math.max(0, input.principal));
	const interest = roundWhole(Math.max(0, input.interest));
	return {
		id: input.id,
		name: input.name,
		principal,
		interest,
		remaining: roundWhole(principal + interest),
		status: input.status
	};
};
/**
* Amount still left to pay: remaining principal + remaining interest.
* Matches Loan detail (total schedule − paid installments), excluding fees.
*/
var computeLoanLiabilities = (loans, payments) => {
	if (!loans?.length) return [];
	return loans.map((loan) => {
		const status = getLoanStatus(loan.fls);
		const name = String(loan.title || loan.id || "Loan");
		const principalFallback = Math.max(0, parseFloat(String(loan.fp ?? "0")) || 0);
		if (status === "completed") return liability({
			id: loan.id,
			name,
			principal: 0,
			interest: 0,
			status
		});
		try {
			const loanData = buildLoanDataFromApiLoan(loan);
			if (!loanData) return liability({
				id: loan.id,
				name,
				principal: principalFallback,
				interest: 0,
				status
			});
			const paymentItems = status === "pending" ? [] : paymentsForLoan(loan.id, payments);
			const result = calculatePaydownOnly(loanData, buildEventsFromApiPayments(paymentItems));
			const scheduleTotal = (result.sum_of_installments ?? 0) + (result.remaining_principal ?? 0) + (result.unpaid_interest ?? 0);
			const installmentsPaid = sumInstallmentsPaid(paymentItems);
			const leftToPay = Math.max(0, scheduleTotal - installmentsPaid);
			const principalLeft = Math.max(0, status === "pending" ? result.effective_principal ?? principalFallback : result.remaining_principal_after_paid ?? result.remaining_principal ?? principalFallback);
			const principal = Math.min(principalLeft, leftToPay);
			const interest = Math.max(0, leftToPay - principal);
			return liability({
				id: loan.id,
				name,
				principal,
				interest,
				status
			});
		} catch {
			return liability({
				id: loan.id,
				name,
				principal: principalFallback,
				interest: 0,
				status
			});
		}
	});
};
// src/integrations/assistantRuntime.ts
init_data();
init_familyTools();
init_model$4();
init_model$3();
init_model$2();
init_loanSort();
init_catalog();
init_data$1();
init_fetchAllRows();
init_requestScope();
/** The app runs in the user's browser timezone; "today" must match it here. */
var RUNTIME_TIME_ZONE = "Europe/Chisinau";
process.env["TZ"] = RUNTIME_TIME_ZONE;
var RuntimeError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.code = code;
		this.name = "RuntimeError";
	}
};
var CONTEXT_TOOL = "get_financial_context";
/** Only useful with the in-app form, which an external assistant cannot open. */
var EXCLUDED_TOOLS = /* @__PURE__ */ new Set(["prepare_transaction"]);
/** Work without a household, but use its data when there is one. */
var FAMILY_AWARE_TOOLS = /* @__PURE__ */ new Set([
	CONTEXT_TOOL,
	"get_category_details",
	"get_cashflow_forecast",
	"get_category_budget_recommendations",
	"get_family_financial_timeline",
	"plan_savings_goal"
]);
var contextDeclaration = {
	name: CONTEXT_TOOL,
	description: "Call this first in a conversation. Returns the DATA SUMMARY the other tools refer to: TODAY, CURRENCY, CATEGORIES (ids and names), yearly and monthly totals and, when enabled, LOANS, EMERGENCY FUND, NET WORTH, TRIPS & PLACES and FAMILY BUDGET. Summary amounts are rounded; use the other tools for exact figures.",
	parameters: {
		type: "object",
		properties: {}
	}
};
var safeParseTrips = (raw) => {
	if (!raw) return [];
	try {
		return parseTrips(raw);
	} catch {
		return [];
	}
};
var unavailable = (what) => new RuntimeError("data_unavailable", `Could not load ${what}. Try again.`);
var encrypted = () => new RuntimeError("encrypted_account", "This account uses end-to-end encryption, so its data cannot be read by external assistants. Use the assistant inside the Expenses app.");
var loadProfile = async (supabase) => {
	const { data, error } = await supabase.rpc("integration_profile");
	const row = Array.isArray(data) ? data[0] : data;
	if (error || !row) throw unavailable("the profile");
	if (row.encryption_status && row.encryption_status !== "off") throw encrypted();
	return row;
};
/** Every row of one table. Fails instead of returning partial data. */
var loadRows = async ({ supabase, uid }, table, orderBy) => {
	const { data, error } = await fetchAllRows((from, to) => {
		let query = supabase.from(table).select("*").eq("user_id", uid);
		for (const column of orderBy) query = query.order(column, { ascending: false });
		return query.order("id").range(from, to);
	});
	if (error) throw unavailable(table);
	if (data.some((row) => row.encrypted_payload)) throw encrypted();
	return data;
};
var loadLoans = async (scope) => {
	const [loanRows, paymentRows] = await Promise.all([loadRows(scope, "loans", ["created_at"]), loadRows(scope, "payments", ["fdt"])]);
	const loans = loanRows.length ? processLoans(loanRows.map(loanFromRow)) : null;
	return {
		loans,
		payments: (loans || []).map((loan) => ({
			loanId: loan.id,
			data: paymentRows.filter((row) => String(row.loan_id) === loan.id).map(paymentFromRow)
		}))
	};
};
/** Family context, or null without a household. Must run inside the scope. */
var loadFamily = async (scope, items) => {
	try {
		scope.family = await loadFamilyData(scope.supabase, scope.uid);
	} catch {
		throw unavailable("the family budget");
	}
	return scope.family ? loadFamilyAiContext(items) : null;
};
/**
* `supabase` must carry the user's own access token: RLS is what limits the
* rows. `uid` must come from the verified token, never from the caller's input.
*/
var createAssistantRuntime = async (input) => {
	const profile = await loadProfile(input.supabase);
	const scope = {
		uid: input.uid,
		supabase: input.supabase,
		tagCatalog: {
			mode: profile.tag_mode === "custom" ? "custom" : "default",
			custom: sanitizeMap(profile.custom_tags)
		}
	};
	const loansEnabled = profile.loans_enabled === true;
	const goalsEnabled = profile.goals_enabled === true;
	const netWorthEnabled = profile.net_worth_enabled === true;
	const tripsEnabled = profile.trips_enabled === true;
	const shareDescriptions = profile.share_descriptions !== false;
	const trips = tripsEnabled ? safeParseTrips(profile.trips) : [];
	const homeCountry = tripsEnabled && typeof profile.home_country === "string" ? profile.home_country.trim().toUpperCase() : "";
	const declarationsFor = (hasLoans, hasFamily) => [contextDeclaration, ...getToolDeclarations({
		loansEnabled,
		hasLoans,
		goalsEnabled,
		netWorthEnabled,
		hasFamily,
		tripsEnabled
	}).filter((tool) => !EXCLUDED_TOOLS.has(tool.name))];
	const withoutFamily = new Set(declarationsFor(true, false).map((tool) => tool.name));
	const buildContext = async (needsFamily) => {
		const [transactionRows, loanData] = await Promise.all([loadRows(scope, "transactions", ["date", "created_at"]), loansEnabled ? loadLoans(scope) : Promise.resolve({
			loans: null,
			payments: []
		})]);
		const items = getAiItems(transactionRows.map(transactionFromRow));
		const loanContext = buildLoanContext(loanData.loans, loanData.payments, shareDescriptions);
		const emergencyFund = normalizeEmergencyFund(profile.emergency_fund ?? {});
		const loansLoaded = loansEnabled && loanData.loans !== null;
		const netWorth = netWorthEnabled ? buildNetWorth({
			emergencyFund: goalsEnabled ? emergencyFund.balance : 0,
			cash: 0,
			customAssets: sanitizeNetWorthAssets(profile.net_worth_assets).items,
			loans: loansEnabled ? computeLoanLiabilities(loanData.loans, loanData.payments) : []
		}) : null;
		const family = needsFamily ? await loadFamily(scope, items) : null;
		const summary = () => [
			buildDataSummary(items, profile.currency || "MDL", shareDescriptions),
			loansEnabled ? loanContext.summary : "",
			goalsEnabled ? formatGoalsSummary(emergencyFund, items) : "",
			netWorth ? formatNetWorthSummary(netWorth, {
				goalsEnabled,
				loansLoaded
			}) : "",
			tripsEnabled ? formatTripsSummary(trips, items, homeCountry || void 0) : "",
			family ? formatFamilySummary(family) : ""
		].filter(Boolean).join("\n\n");
		return {
			summary,
			toolContext: {
				items,
				shareDescriptions,
				loans: loanContext.snapshots,
				loanPayments: loanContext.payments,
				loanSources: loanContext.sources,
				goalsEnabled,
				emergencyFund: goalsEnabled ? emergencyFund : null,
				family,
				netWorthEnabled,
				netWorth,
				loansLoaded,
				tripsEnabled,
				trips,
				homeCountry
			}
		};
	};
	const findTool = (name) => declarationsFor(true, true).find((tool) => tool.name === name) ?? null;
	return {
		listTools: () => runInScope(scope, async () => {
			const [loanData, family] = await Promise.all([loansEnabled ? loadLoans(scope) : null, loadFamily(scope, [])]);
			return declarationsFor(!!loanData?.loans?.length, !!family);
		}),
		findTool,
		callTool: (name, args) => runInScope(scope, async () => {
			if (!findTool(name)) throw new RuntimeError("unknown_tool", `Tool ${name} does not exist or is turned off for this account.`);
			const isContext = name === CONTEXT_TOOL;
			const { summary, toolContext } = await buildContext(FAMILY_AWARE_TOOLS.has(name) || !withoutFamily.has(name));
			if (isContext) return {
				today: localToday(),
				currency: profile.currency || "MDL",
				summary: summary()
			};
			return executeTool(name, args, toolContext);
		})
	};
};
export { CONTEXT_TOOL, RUNTIME_TIME_ZONE, RuntimeError, createAssistantRuntime };
