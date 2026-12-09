CREATE INDEX IF NOT EXISTS "card_workspace_members_member_id_idx" ON "_card_workspace_members" USING btree ("workspaceMemberId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "card_labels_label_id_idx" ON "_card_labels" USING btree ("labelId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "list_board_id_idx" ON "list" USING btree ("boardId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_members_user_workspace_idx" ON "workspace_members" USING btree ("userId","workspaceId");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "routine_board_id_idx" ON "routine" USING btree ("boardId");