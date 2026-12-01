import Link from "next/link";
import type { Metadata } from "next";
import type { SVGProps } from "react";
import { Logo } from "@/shared/ui/logo";
import { Badge } from "@/shared/ui/badge";
import { DEMO_ACCOUNTS } from "@/shared/constants";
import {
  ArrowRight,
  BarChart,
  Building,
  Calculator,
  CheckCircle,
  Handshake,
  Leaf,
  MapPin,
  Package,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
} from "@/shared/ui/icons";

export const metadata: Metadata = {
  title: "CropDirect — Crop selling, made clear",
  description:
    "Track puhunan, find your break-even price, compare the true net profit of every buyer offer, and lock in fair mango deals.",
};

const features = [
  {
    icon: Wallet,
    title: "Puhunan tracker",
    description:
      "Log fertilizer, labor, hauling, and every production cost per cycle so your true investment is never a guess.",
  },
  {
    icon: Calculator,
    title: "Break-even calculator",
    description:
      "Turn puhunan and expected yield into a clear price per kilo — then set a target that protects your margin.",
  },
  {
    icon: Package,
    title: "Harvest by grade",
    description:
      "Record Good, LO, and Disregard harvests separately, track remaining stock, and publish lots to the marketplace.",
  },
  {
    icon: Handshake,
    title: "Private offers",
    description:
      "Buyers submit offers directly to a listing. Sellers compare bids without exposing them to other buyers.",
  },
  {
    icon: BarChart,
    title: "True Net Profit",
    description:
      "See profit after allocated puhunan and transport — the number that actually lands in your pocket.",
  },
  {
    icon: ShieldCheck,
    title: "Deal lock-in",
    description:
      "Record downpayments, price changes, and inspections. Buyer documents are verified by an admin.",
  },
];

const steps = [
  {
    number: "01",
    title: "Record your puhunan",
    description: "Add expenses and workers for the cycle. CropDirect computes cost per kilo.",
    icon: Wallet,
  },
  {
    number: "02",
    title: "Grade and list your harvest",
    description: "Log kilos by grade, then publish a lot with your asking price per kilo.",
    icon: Package,
  },
  {
    number: "03",
    title: "Compare true profit",
    description: "Every offer is ranked after puhunan and transport, not just the bid price.",
    icon: BarChart,
  },
  {
    number: "04",
    title: "Lock in the deal",
    description: "Accept an offer, record the downpayment, and track delivery and inspection.",
    icon: LockIcon,
  },
];

function LockIcon(props: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={props.size ?? 18}
      height={props.size ?? 18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </svg>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-medium text-stone-600 md:flex">
            <a href="#features" className="transition hover:text-brand-700">
              Features
            </a>
            <a href="#how-it-works" className="transition hover:text-brand-700">
              How it works
            </a>
            <a href="#roles" className="transition hover:text-brand-700">
              For managers & buyers
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
            >
              Get started
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-32 -top-40 h-[420px] w-[420px] rounded-full bg-brand-100/70 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 left-1/4 h-[360px] w-[360px] rounded-full bg-mango-100/70 blur-3xl" />

          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:px-8 lg:pb-24">
            <div>
              <Badge tone="mango" dot>
                Built for Zamboanga Sibugay mango managers
              </Badge>
              <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-stone-900 sm:text-5xl lg:text-[3.4rem]">
                CropDirect{" "}
                <span className="block text-brand-700">Crop selling, made clear.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-stone-600">
                CropDirect connects your production costs to the price you accept. Track puhunan,
                find your break-even, compare offers by <strong>true net profit</strong>, and lock in
                deals with verified buyers — all in one lightweight workspace.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
                >
                  Create a free account
                  <ArrowRight size={16} />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-stone-700 ring-1 ring-inset ring-stone-200 transition hover:bg-stone-50"
                >
                  Try a demo account
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-stone-500">
                {[
                  "No payment processing",
                  "Formula-based, not predictive",
                  "Mobile-friendly",
                ].map((item) => (
                  <span key={item} className="inline-flex items-center gap-1.5">
                    <CheckCircle size={14} className="text-brand-600" />
                    {item}
                  </span>
                ))}
              </div>
            </div>

            {/* Product preview card */}
            <div className="relative">
              <div className="absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-brand-200/50 via-white to-mango-200/40 blur-xl" />
              <div className="relative rounded-3xl border border-stone-200 bg-white p-5 shadow-xl shadow-stone-900/5 sm:p-6">
                <div className="flex items-center justify-between gap-3 border-b border-stone-100 pb-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-stone-400">
                      Cycle overview
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-stone-900">
                      Mango Tree · 80 trees
                    </p>
                  </div>
                  <Badge tone="emerald" dot>
                    Active
                  </Badge>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-stone-50 p-3.5">
                    <p className="text-[11px] font-medium text-stone-500">Total puhunan</p>
                    <p className="mt-1 text-xl font-semibold tracking-tight text-stone-900">
                      ₱30,500
                    </p>
                  </div>
                  <div className="rounded-xl bg-brand-50 p-3.5">
                    <p className="text-[11px] font-medium text-brand-700">Break-even / kg</p>
                    <p className="mt-1 text-xl font-semibold tracking-tight text-brand-800">
                      ₱3.18
                    </p>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-stone-200 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-700">Offer ranking</span>
                    <span className="text-stone-400">True net profit</span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {[
                      { name: "Carlos Buyer", price: "₱57.00", profit: "₱23,400", best: true },
                      { name: "Local trader", price: "₱54.50", profit: "₱21,100", best: false },
                      { name: "Processor", price: "₱52.00", profit: "₱18,500", best: false },
                    ].map((offer) => (
                      <div key={offer.name} className="flex items-center gap-3">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                            offer.best
                              ? "bg-brand-700 text-white"
                              : "bg-stone-100 text-stone-500"
                          }`}
                        >
                          {offer.best ? "1" : offer.name[0]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-stone-800">
                            {offer.name}
                          </p>
                          <p className="text-[10px] text-stone-500">{offer.price} / kg</p>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            offer.best ? "text-brand-700" : "text-stone-600"
                          }`}
                        >
                          {offer.profit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2 rounded-xl bg-mango-50 p-3 text-[11px] text-mango-900 ring-1 ring-inset ring-mango-200">
                  <Truck size={15} className="shrink-0" />
                  Deliver trips add GPS distance and delivery cost to the comparison.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="border-y border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-700">
                Everything in one place
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900">
                Built around the real math of mango farming
              </h2>
              <p className="mt-3 text-sm leading-6 text-stone-600">
                No guesswork and no black-box predictions. CropDirect uses the numbers you enter and
                transparent formulas you can check.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="rounded-2xl border border-stone-200 bg-stone-50/60 p-5 transition hover:border-brand-200 hover:bg-white hover:shadow-sm"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                      <Icon size={19} />
                    </span>
                    <h3 className="mt-4 text-sm font-semibold text-stone-900">{feature.title}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-stone-500">{feature.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-700">
                From farm to deal
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900">
                Four steps to a fair price
              </h2>
            </div>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800"
            >
              Start now <ArrowRight size={15} />
            </Link>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.number} className="relative rounded-2xl border border-stone-200 bg-white p-5">
                  <span className="text-[11px] font-bold tracking-[0.18em] text-brand-600">
                    {step.number}
                  </span>
                  <span className="mt-3 flex h-10 w-10 items-center justify-center rounded-xl bg-mango-50 text-mango-700 ring-1 ring-mango-100">
                    <Icon size={19} />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-stone-900">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-5 text-stone-500">{step.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="border-y border-stone-200 bg-white">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-3 lg:px-8 lg:py-20">
            {[
              {
                icon: Leaf,
                title: "For managers",
                tone: "brand" as const,
                points: [
                  "Track puhunan per cycle and per kilo",
                  "Know your break-even before you negotiate",
                  "Rank offers by true net profit",
                  "Record downpayment and delivery milestones",
                ],
              },
              {
                icon: Store,
                title: "For buyers",
                tone: "mango" as const,
                points: [
                  "Browse lots by grade and location",
                  "Submit private offers per listing",
                  "Verify seller details and delivery terms",
                  "Track your commitments and payments",
                ],
              },
              {
                icon: ShieldCheck,
                title: "For admins",
                tone: "violet" as const,
                points: [
                  "Review buyer documents and verification",
                  "Manage users, roles, and accounts",
                  "Monitor marketplace activity and technical settings",
                  "Keep marketplace trust accountable",
                ],
              },
            ].map((role) => {
              const Icon = role.icon;
              return (
                <div key={role.title} className="rounded-2xl border border-stone-200 p-6">
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${
                      role.tone === "brand"
                        ? "bg-brand-50 text-brand-700 ring-brand-100"
                        : role.tone === "mango"
                          ? "bg-mango-50 text-mango-700 ring-mango-100"
                          : "bg-violet-50 text-violet-700 ring-violet-100"
                    }`}
                  >
                    <Icon size={21} />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight text-stone-900">
                    {role.title}
                  </h3>
                  <ul className="mt-3 space-y-2">
                    {role.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-xs leading-5 text-stone-600">
                        <CheckCircle size={14} className="mt-0.5 shrink-0 text-brand-600" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        {/* Demo accounts */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-brand-200 bg-gradient-to-br from-brand-50 via-white to-mango-50 p-6 sm:p-10">
            <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-center">
              <div>
                <Badge tone="emerald" dot>
                  Seeded demo data
                </Badge>
                <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900 sm:text-3xl">
                  Explore the full workflow instantly
                </h2>
                <p className="mt-3 text-sm leading-6 text-stone-600">
                  Sign in with a demo account to see production cycles, listings, offers, deals,
                  payments, and admin approvals already populated.
                </p>
                <div className="mt-4 flex items-center gap-2 text-xs text-stone-500">
                  <MapPin size={14} className="text-brand-600" />
                  Demo password for every account:{" "}
                  <span className="font-mono font-semibold text-stone-800">password123</span>
                </div>
                <Link
                  href="/login"
                  className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-brand-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
                >
                  Open demo login
                  <ArrowRight size={16} />
                </Link>
              </div>
              <div className="grid gap-3">
                {DEMO_ACCOUNTS.map((account) => (
                  <div
                    key={account.email}
                    className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white/80 p-4 backdrop-blur"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-100 text-brand-800">
                      {account.role === "Manager" ? (
                        <Leaf size={17} />
                      ) : account.role === "Buyer" ? (
                        <Store size={17} />
                      ) : account.role === "Business Owner" ? (
                        <Building size={17} />
                      ) : (
                        <ShieldCheck size={17} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-stone-900">{account.role}</p>
                      <p className="truncate text-xs text-stone-500">{account.email}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-stone-100 px-2 py-1 text-[10px] font-semibold text-stone-500">
                      {account.note.split(",")[0]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Logo compact />
            <span className="text-xs text-stone-500">
              CropDirect · Group 08 project viability prototype
            </span>
          </div>
          <p className="text-[11px] text-stone-400">
            Payments are recorded for tracking only. CropDirect does not process money transfers.
          </p>
        </div>
      </footer>
    </div>
  );
}
