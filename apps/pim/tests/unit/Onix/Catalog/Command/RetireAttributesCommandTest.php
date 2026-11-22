<?php

declare(strict_types=1);

namespace Onix\Catalog\Command;

use Akeneo\Pim\Structure\Component\AttributeTypes;
use Akeneo\Pim\Structure\Component\Model\Attribute;
use Akeneo\Pim\Structure\Component\Repository\AttributeRepositoryInterface;
use Akeneo\Tool\Component\StorageUtils\Remover\RemoverInterface;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class RetireAttributesCommandTest extends TestCase
{
    public function testItReportsMissingAttributesAndSucceeds(): void
    {
        $repository = $this->createMock(AttributeRepositoryInterface::class);
        $repository->expects(self::exactly(4))
            ->method('findOneByIdentifier')
            ->willReturn(null);
        $remover = $this->createMock(RemoverInterface::class);
        $remover->expects(self::never())->method('remove');

        $tester = new CommandTester(new RetireAttributesCommand($repository, $remover));

        self::assertSame(Command::SUCCESS, $tester->execute([]));
        self::assertStringContainsString('onix_cover: ausente', $tester->getDisplay());
        self::assertStringContainsString('onix_author_bio: ausente', $tester->getDisplay());
    }

    public function testItRemovesEveryPresentAttribute(): void
    {
        $attribute = new Attribute();
        $attribute->setCode('retired');
        $attribute->setType(AttributeTypes::TEXT);
        $repository = $this->createMock(AttributeRepositoryInterface::class);
        $repository->method('findOneByIdentifier')->willReturn($attribute);
        $remover = $this->createMock(RemoverInterface::class);
        $remover->expects(self::exactly(4))->method('remove')->with($attribute);

        $tester = new CommandTester(new RetireAttributesCommand($repository, $remover));

        self::assertSame(Command::SUCCESS, $tester->execute([]));
        self::assertSame(4, substr_count($tester->getDisplay(), ': retirado'));
    }

    public function testItToleratesAnAuditFailureAfterDeletion(): void
    {
        $attribute = new Attribute();
        $attribute->setCode('retired');
        $attribute->setType(AttributeTypes::TEXT);
        $repository = $this->createMock(AttributeRepositoryInterface::class);
        $repository->expects(self::exactly(5))
            ->method('findOneByIdentifier')
            ->willReturnOnConsecutiveCalls($attribute, null, null, null, null);
        $remover = $this->createMock(RemoverInterface::class);
        $remover->expects(self::once())
            ->method('remove')
            ->willThrowException(new RuntimeException('audit user missing'));

        $tester = new CommandTester(new RetireAttributesCommand($repository, $remover));

        self::assertSame(Command::SUCCESS, $tester->execute([]));
        self::assertStringContainsString('onix_cover: retirado', $tester->getDisplay());
    }

    public function testItRethrowsARealRemovalFailure(): void
    {
        $attribute = new Attribute();
        $attribute->setCode('retired');
        $attribute->setType(AttributeTypes::TEXT);
        $repository = $this->createMock(AttributeRepositoryInterface::class);
        $repository->method('findOneByIdentifier')->willReturn($attribute);
        $remover = $this->createMock(RemoverInterface::class);
        $remover->method('remove')->willThrowException(new RuntimeException('database unavailable'));
        $tester = new CommandTester(new RetireAttributesCommand($repository, $remover));

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('database unavailable');

        $tester->execute([]);
    }
}
