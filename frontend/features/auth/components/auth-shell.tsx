import Link from "next/link";
import { Logo } from "@/shared/ui/logo";
import { CheckCircle, Leaf, ShieldCheck, TrendingUp } from "@/shared/ui/icons";

const highlights = [
  {
    icon: TrendingUp,
    title: "Know your true net profit",
    description: "Compare every buyer offer after puhunan and transport — not just the headline price.",
  },
  {
    icon: ShieldCheck,
    title: "Deal with verified accounts",
    description: "Buyer, farmer, and business documents are reviewed before trading privileges unlock.",
  },
  {
    icon: Leaf,
    title: "Built for crop production",
    description: "Track production costs, grade your harvest, and lock in fair prices per unit or kilo.",
  },
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-brand-800 p-10 text-white lg:flex xl:p-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-600/50 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-mango-500/20 blur-3xl" />

        <div className="relative">
          <Link href="/">
            <Logo light />
          </Link>
        </div>

        <div className="relative max-w-md">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-brand-100 ring-1 ring-inset ring-white/20">
            <Leaf size={13} /> Group 08 · Project viability
          </p>
          <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">
            From puhunan to payout, every harvest accounted for.
          </h1>
          <p className="mt-4 text-sm leading-6 text-brand-100/90">
            CropDirect gives farmers, managers, and business owners a clear view of production costs,
            break-even price, and the real profit behind each buyer offer.
          </p>

          <ul className="mt-8 space-y-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-mango-300 ring-1 ring-inset ring-white/15">
                    <Icon size={16} />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{item.title}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-brand-100/80">
                      {item.description}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-brand-200">
          <CheckCircle size={14} className="text-mango-300" />
          IDs and business papers are private and reviewed by authorized staff only.
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8 lg:hidden">
          <Link href="/">
            <Logo />
          </Link>
          <Link
            href="/"
            className="text-xs font-semibold text-stone-500 transition hover:text-brand-700"
          >
            Back to home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-7">
              <h2 className="text-2xl font-semibold tracking-tight text-stone-900 sm:text-3xl">
                {title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-stone-500">{subtitle}</p>
            </div>
            {children}
            {footer ? <div className="mt-6 text-center text-sm text-stone-500">{footer}</div> : null}
          </div>
        </div>

        <div className="hidden px-8 pb-6 text-center text-[11px] text-stone-400 lg:block">
          CropDirect · Crop selling, made clear
        </div>
      </div>
    </div>
  );
}