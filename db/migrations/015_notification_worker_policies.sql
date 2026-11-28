-- Admin-only membership lifecycle and trusted delivery worker writes.
BEGIN;
CREATE POLICY member_subscriptions_admin_manage ON member_subscriptions FOR ALL
 USING(current_setting('app.is_super_admin',true)='true')
 WITH CHECK(current_setting('app.is_super_admin',true)='true');
CREATE POLICY notification_delivery_logs_admin_insert ON notification_delivery_logs FOR INSERT
 WITH CHECK(current_setting('app.is_super_admin',true)='true');
COMMIT;