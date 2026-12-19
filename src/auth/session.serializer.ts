import { Injectable } from '@nestjs/common';
import { PassportSerializer } from '@nestjs/passport';
import { UsersService } from '../users/users.service';
import type { MeDto } from './dto/me.dto';

/** Only the user id lives in the session; the rest is read fresh on each request. */
@Injectable()
export class SessionSerializer extends PassportSerializer {
  constructor(private readonly users: UsersService) {
    super();
  }

  serializeUser(user: MeDto, done: (err: unknown, id?: string) => void): void {
    done(null, user.id);
  }

  async deserializeUser(id: string, done: (err: unknown, user?: MeDto | false) => void): Promise<void> {
    try {
      const user = await this.users.findById(id);
      // A deleted user ends the session instead of failing the request.
      done(null, user ? { id: user.id, email: user.email } : false);
    } catch (error) {
      done(error);
    }
  }
}
