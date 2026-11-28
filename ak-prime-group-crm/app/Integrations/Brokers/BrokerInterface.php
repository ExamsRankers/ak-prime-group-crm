<?php
declare(strict_types=1);
namespace App\Integrations\Brokers;
interface BrokerInterface {
    public function authorizationUrl(int $userId): string;
    public function exchangeAuthorizationCode(int $userId, string $code): void;
    public function placeOrder(int $userId, array $order, string $authorizationReference): array;
    public function orderStatus(int $userId, string $brokerOrderId): array;
}
