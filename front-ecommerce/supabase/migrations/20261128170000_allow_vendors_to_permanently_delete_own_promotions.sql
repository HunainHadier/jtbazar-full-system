DROP POLICY IF EXISTS promotions_vendor_delete_own ON public.promotions;

CREATE POLICY promotions_vendor_delete_own
ON public.promotions
FOR DELETE
TO authenticated
USING (
  seller_id IS NOT NULL
  AND is_platform_wide = false
  AND EXISTS (
    SELECT 1
    FROM public.seller_profiles s
    WHERE s.id = promotions.seller_id
      AND s.user_id = (SELECT auth.uid())
  )
);
