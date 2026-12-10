import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { ClientToDoService } from "./client-to-do.service";

@Controller("client-to-do")
export class ClientToDoController {
  constructor(private readonly clientToDo: ClientToDoService) {}

  /** Solo il numero di "Tocca a te" del cliente, per il pallino del menu (docs/changelog/2026-12-10-tocca-a-te-sul-server.md). */
  @UseGuards(JwtAuthGuard)
  @Get("count")
  count(@Req() req: AuthenticatedRequest) {
    return this.clientToDo.count(req.user.userId);
  }
}
