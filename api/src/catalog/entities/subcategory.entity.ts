import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Category } from './category.entity';

@Entity('subcategories')
export class Subcategory {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  code: string;

  @Column({ name: 'category_code', type: 'varchar', length: 10 })
  categoryCode: string;

  @ManyToOne(() => Category, { nullable: false })
  @JoinColumn({ name: 'category_code' })
  category: Category;

  @Column({ type: 'varchar', length: 100, nullable: true })
  name: string | null;
}
