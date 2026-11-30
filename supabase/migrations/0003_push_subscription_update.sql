-- Saving a push subscription is an insert-or-update on its endpoint, which needs update
-- permission too (KAN-27). The existing policy already limits rows to their owner.
grant update on public.push_subscriptions to authenticated;
