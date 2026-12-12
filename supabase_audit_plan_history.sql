-- READ ONLY: run this first to assess what the previous migration changed.
-- This script does not update or delete anything.

select
  "id_Plan",
  nombre,
  precio,
  is_active
from public."Plans"
order by "id_Plan";

select
  plan_id,
  status,
  count(*) as payment_records,
  count(final_price) as records_with_saved_amount,
  count(*) filter (where final_price is null) as records_without_saved_amount,
  sum(final_price) as saved_revenue
from public.payment_requests
group by plan_id, status
order by plan_id, status;

-- Helps identify the historical standard amount without changing data.
select
  plan_id,
  final_price,
  count(*) as occurrences
from public.payment_requests
where final_price is not null
group by plan_id, final_price
order by plan_id, occurrences desc, final_price desc;
