# Fix Summary: Dashboard Revenue Period Mismatch

## Issue
The admin dashboard `/overview` endpoint had a mismatch between the `revenue_period` response field and the actual revenue data calculation.

**Root cause**: 
- `revenue_period: q.period ?? 'mtd'` set the period label from the query parameter
- But the revenue calculation always used orders from the current month only (`monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))`)
- This caused a mismatch: if UI sent `period=last_30_days`, the response would say `revenue_period: "last 30 days"` but the data would be for current month

## Fix Applied
Modified `src/routes/admin.routes.ts`:

1. Added `getRevenuePeriod(q)` function that:
   - Reads the `period` query parameter
   - Returns the appropriate `from` date based on period (`mtd`, `last_30_days`, `ytd`, `custom`)
   - Returns a matching `periodLabel`

2. Updated the `/overview` endpoint to:
   - Call `getRevenuePeriod(q)` to get `from` date and `periodLabel`
   - Use `from` for the `monthOrders` Prisma query (instead of hardcoded `monthStart`)
   - Use `periodLabel` for the `revenue_period` response field

## Supported Periods
- `mtd` (month-to-date) - default
- `last_30_days` - last 30 days
- `ytd` (year-to-date) - from January 1st of current year
- `custom` - configurable via `days` query parameter

## Files Modified
- `src/routes/admin.routes.ts` - Added `getRevenuePeriod` function and updated the `/overview` endpoint