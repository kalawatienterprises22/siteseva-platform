-- Permit the authenticated requirement owner to create in-app notification records
-- and queue delivery work for eligible recipients. Recipient access remains self-only.
BEGIN;
CREATE POLICY notifications_owner_dispatch ON notifications FOR INSERT
 WITH CHECK (EXISTS(SELECT 1 FROM requirement_posts p WHERE p.id=requirement_post_id AND p.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY notification_outbox_owner_dispatch ON notification_outbox FOR INSERT
 WITH CHECK (EXISTS(SELECT 1 FROM notifications n JOIN requirement_posts p ON p.id=n.requirement_post_id WHERE n.id=notification_id AND p.owner_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY notification_delivery_owner_insert ON notification_delivery_logs FOR INSERT
 WITH CHECK (EXISTS(SELECT 1 FROM notifications n WHERE n.id=notification_id AND n.recipient_user_id=NULLIF(current_setting('app.user_id',true),'')::uuid));
COMMIT;