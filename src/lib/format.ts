export const taka = (v: unknown) => Number(v).toLocaleString("en-IN");
// today in Bangladesh as YYYY-MM-DD
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
