-- Enable the NOEST carrier while preserving the existing encrypted connection table.

alter table public.delivery_carrier_connections
  drop constraint if exists delivery_carrier_provider;

alter table public.delivery_carrier_connections
  add constraint delivery_carrier_provider
  check (provider in ('yalidine', 'noest'));

comment on column public.delivery_carrier_connections.provider is
  'Supported carrier identifier: yalidine or noest.';

notify pgrst, 'reload schema';
