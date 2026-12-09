import { Module } from "@nestjs/common";

import { AttachmentModule } from "../attachment/attachment.module.js";
import { BoardMemberModule } from "../board-member/board-member.module.js";
import { BoardLabelModule } from "../board-label/board-label.module.js";
import { BoardModule } from "../board/board.module.js";
import { CardModule } from "../card/card.module.js";
import { ChecklistModule } from "../checklist/checklist.module.js";
import { FeedbackModule } from "../feedback/feedback.module.js";
import { HardcoreModule } from "../hardcore/hardcore.module.js";
import { LabelModule } from "../label/label.module.js";
import { ListModule } from "../list/list.module.js";
import { MemberModule } from "../member/member.module.js";
import { PermissionModule } from "../permission/permission.module.js";
import { PlannerModule } from "../planner/planner.module.js";
import { ReviewModule } from "../review/review.module.js";
import { UserModule } from "../user/user.module.js";
import { WebhookModule } from "../webhook/webhook.module.js";
import { WeekModule } from "../week/week.module.js";
import { WorkspaceModule } from "../workspace/workspace.module.js";
import { McpHttpController } from "./mcp.controller.js";
import { AttachmentTools } from "./tools/attachment.tools.js";
import { BoardLabelTools } from "./tools/board-label.tools.js";
import { BoardMemberTools } from "./tools/board-member.tools.js";
import { BoardTools } from "./tools/board.tools.js";
import { CardTools } from "./tools/card.tools.js";
import { ChecklistTools } from "./tools/checklist.tools.js";
import { FeedbackTools } from "./tools/feedback.tools.js";
import { HardcoreTools } from "./tools/hardcore.tools.js";
import { LabelTools } from "./tools/label.tools.js";
import { ListTools } from "./tools/list.tools.js";
import { MemberTools } from "./tools/member.tools.js";
import { PermissionTools } from "./tools/permission.tools.js";
import { PlannerTools } from "./tools/planner.tools.js";
import { ReviewTools } from "./tools/review.tools.js";
import { RoutineTools } from "./tools/routine.tools.js";
import { UserTools } from "./tools/user.tools.js";
import { WebhookTools } from "./tools/webhook.tools.js";
import { WeekTools } from "./tools/week.tools.js";
import { WorkspaceTools } from "./tools/workspace.tools.js";

@Module({
  imports: [
    AttachmentModule,
    BoardModule,
    BoardLabelModule,
    BoardMemberModule,
    CardModule,
    ChecklistModule,
    FeedbackModule,
    HardcoreModule,
    LabelModule,
    ListModule,
    MemberModule,
    PermissionModule,
    UserModule,
    PlannerModule,
    ReviewModule,
    WebhookModule,
    WeekModule,
    WorkspaceModule,
  ],
  controllers: [
    McpHttpController,
    AttachmentTools,
    BoardTools,
    BoardLabelTools,
    BoardMemberTools,
    CardTools,
    ChecklistTools,
    FeedbackTools,
    HardcoreTools,
    LabelTools,
    ListTools,
    MemberTools,
    PermissionTools,
    UserTools,
    PlannerTools,
    ReviewTools,
    RoutineTools,
    WebhookTools,
    WeekTools,
    WorkspaceTools,
  ],
})
export class McpModule {}
