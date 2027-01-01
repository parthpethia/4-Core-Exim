/**
 * Build a WhatsApp quotation link with pre-filled product context.
 * Intentionally excludes any price/cost information.
 */
export function buildWhatsAppQuoteUrl({
  companyWhatsapp,
  productName,
  brand,
  categoryName,
  strength,
  packagingSize,
}) {
  const whatsappNumber = (companyWhatsapp || '+919146065002').replace(/[^0-9]/g, '');
  const lines = [
    'Hello 4Core Exim Trade Desk,',
    '',
    'I would like to request the price quotation and MOQ for:',
    '',
    `Product: ${productName}`,
    brand ? `Brand: ${brand}` : null,
    categoryName ? `Category: ${categoryName}` : null,
    strength ? `Strength: ${strength}` : null,
    packagingSize ? `Packing: ${packagingSize}` : null,
    '',
    'Please connect with me personally to share FOB Mumbai / CIF pricing and batch CoA availability.',
  ].filter((line) => line !== null);

  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
}
