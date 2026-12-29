const messages: Record<string, string> = {
  invalid: "Check the values and try again.",
  taken: "That unit code is already used.",
  occupied: "This unit is not free from that date.",
  toomuch: "Payment is more than the due amount.",
  advance: "Not enough advance, or the amount is more than the due.",
  haspayment: "This tenant has payments. Remove them first, or use End tenancy.",
  file: "Only JPG, PNG, WEBP or PDF up to 4 MB. Nothing was saved.",
  upload: "Photo upload failed, nothing was saved. Check BLOB_READ_WRITE_TOKEN, or save without a photo.",
  document: "Choose a JPG, PNG, WEBP or PDF file up to 4 MB.",
  prevtenant: "The date must be at least one month after the previous tenant started.",
  nobefore: "There is rent before this date and no earlier tenant to give it to.",
  advancemonth: "A month that would move was paid from advance. Remove that payment first.",
  saved: "Saved and synced with Accounts.xlsx.",
  created: "Rent created for the month.",
  "excel-locked": "Saved on the site. Accounts.xlsx could not be updated (Excel may be read-only) — close Excel and refresh to sync the file.",
};

export function Message({ error, ok }: { error?: string; ok?: string }) {
  const message = messages[error ?? ok ?? ""];
  if (!message) return null;
  return <p role="status" className={`sticky top-2 z-10 mb-4 rounded border bg-background p-3 ${error ? "text-red-600" : "text-green-700"}`}>{message}</p>;
}
