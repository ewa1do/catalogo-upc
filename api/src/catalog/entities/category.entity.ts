import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('categories')
export class Category {
  @PrimaryColumn({ type: 'varchar', length: 10 })
  code: string;

  // El CSV no trae nombres: queda en NULL hasta que exista un CRUD de categorías.
  @Column({ type: 'varchar', length: 100, nullable: true })
  name: string | null;
}
