import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  // Devuelve null si no existe: decidir qué responder es tarea de quien llama (AuthService).
  findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email });
  }
}
