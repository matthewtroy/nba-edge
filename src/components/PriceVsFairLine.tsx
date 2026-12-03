import {
  formatPriceVsFair,
  priceVsFairClass,
  priceVsFairTone,
} from "@lib/price-vs-fair";

export function PriceVsFairLine({
  price,
  fair,
}: {
  price?: number | null;
  fair?: number | null;
}) {
  if (price == null || fair == null || price <= 1 || fair <= 1) return null;
  const tone = priceVsFairTone(price, fair);
  return (
    <p
      className={`text-[11px] tabular-nums leading-snug ${priceVsFairClass(tone)}`}
      data-testid="price-vs-fair"
    >
      {formatPriceVsFair(price, fair)}
    </p>
  );
}
