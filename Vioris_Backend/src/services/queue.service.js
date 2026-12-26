const prisma = require('../config/prisma');
const { buildPriceBreakdown } = require('../utils/currency');

const TIER_BONUS_SCORE = {
  ADMIN: 100,
  PRO: 80,
  VIP: 50,
  FREE: 0,
};

async function listSmartQueues(filters = {}) {
  const where = {};
  if (filters.userId) where.userId = String(filters.userId);
  if (filters.targetId) where.targetId = String(filters.targetId);
  if (filters.status) where.status = String(filters.status).toUpperCase();

  const queues = await prisma.smartQueue.findMany({
    where,
    include: {
      user: {
        select: { id: true, fullName: true, email: true, tier: true, credits: true },
      },
      target: {
        select: {
          id: true,
          name: true,
          skuId: true,
          category: true,
          platform: true,
          countryCode: true,
          basePriceUsd: true,
          stockStatus: true,
        },
      },
    },
    orderBy: [{ priorityScore: 'desc' }, { joinedAt: 'asc' }],
  });

  return queues.map((q) => ({
    ...q,
    target: q.target
      ? {
          ...q.target,
          priceBreakdown: buildPriceBreakdown(q.target.basePriceUsd),
        }
      : null,
  }));
}

/**
 * Join / stake Credits into a SmartQueue slot for a target SKU or Concert ticket
 */
async function joinSmartQueue({
  userId,
  targetId,
  creditsStaked = 30,
  autoReserve = true,
}) {
  if (!userId || !targetId) {
    const err = new Error('userId and targetId are required');
    err.statusCode = 400;
    throw err;
  }

  const stake = Math.round(Number(creditsStaked));
  if (!Number.isFinite(stake) || stake < 0) {
    const err = new Error('creditsStaked must be a non-negative integer');
    err.statusCode = 400;
    throw err;
  }

  const [user, target] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.scarcityTarget.findUnique({ where: { id: targetId } }),
  ]);

  if (!user) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  if (!target) {
    const err = new Error('ScarcityTarget not found');
    err.statusCode = 404;
    throw err;
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const existing = await tx.smartQueue.findUnique({
      where: { uniq_user_target_queue: { userId, targetId } },
    });

    if (existing && existing.status === 'WAITING') {
      const err = new Error('User is already queued in WAITING status for this target');
      err.statusCode = 409;
      throw err;
    }

    if (stake > 0) {
      const debit = await tx.user.updateMany({
        where: { id: userId, credits: { gte: stake } },
        data: { credits: { decrement: stake } },
      });
      if (debit.count === 0) {
        const err = new Error(`Insufficient credits to stake ${stake} Credits in SmartQueue`);
        err.statusCode = 402;
        throw err;
      }
    }

    const updatedUser = await tx.user.findUnique({ where: { id: userId } });
    const priorityScore = (TIER_BONUS_SCORE[user.tier] || 0) + stake * 2;

    const queueEntry = existing
      ? await tx.smartQueue.update({
          where: { id: existing.id },
          data: {
            priorityScore,
            creditsStaked: stake,
            status: 'WAITING',
            autoReserve: Boolean(autoReserve),
            joinedAt: new Date(),
          },
        })
      : await tx.smartQueue.create({
          data: {
            userId,
            targetId,
            priorityScore,
            creditsStaked: stake,
            status: 'WAITING',
            autoReserve: Boolean(autoReserve),
          },
        });

    // Re-compute 1-based position across WAITING queue for this target
    const higherCount = await tx.smartQueue.count({
      where: {
        targetId,
        status: 'WAITING',
        OR: [
          { priorityScore: { gt: priorityScore } },
          {
            priorityScore,
            joinedAt: { lt: queueEntry.joinedAt },
          },
        ],
      },
    });
    const position = higherCount + 1;

    const finalEntry = await tx.smartQueue.update({
      where: { id: queueEntry.id },
      data: { position },
      include: { target: { select: { id: true, name: true, skuId: true } } },
    });

    if (stake > 0) {
      await tx.creditTransaction.create({
        data: {
          userId,
          amount: -stake,
          balanceAfter: updatedUser.credits,
          type: 'STAKE_QUEUE',
          currency: 'USD',
          referenceId: finalEntry.id,
          description: `Đặt slot SmartQueue (${stake} Credits) cho ${target.name}`,
        },
      });
    }

    return {
      queue: finalEntry,
      remainingCredits: updatedUser.credits,
    };
  });

  return {
    success: true,
    ...txResult,
  };
}

/**
 * Leave SmartQueue & refund staked Credits (enforces slot ownership when requesterId provided)
 */
async function leaveSmartQueue(queueId, requesterId = null) {
  const queue = await prisma.smartQueue.findUnique({
    where: { id: queueId },
    include: { target: true },
  });
  if (!queue) {
    const err = new Error('SmartQueue entry not found');
    err.statusCode = 404;
    throw err;
  }
  if (requesterId && queue.userId !== requesterId) {
    const err = new Error('Forbidden: you do not own this SmartQueue slot');
    err.statusCode = 403;
    throw err;
  }
  if (queue.status !== 'WAITING') {
    const err = new Error(`Cannot cancel SmartQueue from status ${queue.status}`);
    err.statusCode = 409;
    throw err;
  }

  const refund = queue.creditsStaked || 0;

  return prisma.$transaction(async (tx) => {
    const updatedQueue = await tx.smartQueue.update({
      where: { id: queueId },
      data: { status: 'CANCELLED', position: null },
    });

    const updatedUser = await tx.user.update({
      where: { id: queue.userId },
      data: { credits: { increment: refund } },
    });

    if (refund > 0) {
      await tx.creditTransaction.create({
        data: {
          userId: queue.userId,
          amount: refund,
          balanceAfter: updatedUser.credits,
          type: 'REFUND',
          currency: 'USD',
          referenceId: queue.id,
          description: `Hoàn ${refund} Credits hủy slot SmartQueue (${queue.target?.name || queue.targetId})`,
        },
      });
    }

    return {
      success: true,
      queue: updatedQueue,
      refundedCredits: refund,
      newBalance: updatedUser.credits,
    };
  });
}

/**
 * Pay for a Captured Cart item in Tab 2 (`Pay Captured Cart -20 CR`):
 * Atomically deducts Credits in PostgreSQL, marks matching SmartQueue as MATCHED,
 * records CreditTransaction, and enforces idempotency against double charges.
 */
async function payCapturedCart({
  userId,
  queueId = null,
  targetId = null,
  skuCode = null,
  creditCost = 20,
}) {
  if (!userId) {
    const err = new Error('userId is required');
    err.statusCode = 400;
    throw err;
  }

  const cost = Math.round(Number(creditCost));
  if (!Number.isFinite(cost) || cost <= 0 || cost > 5000) {
    const err = new Error('creditCost must be a positive integer between 1 and 5000');
    err.statusCode = 400;
    throw err;
  }

  let resolvedTargetId = targetId ? String(targetId).trim() : null;
  let targetName = skuCode ? String(skuCode) : 'Captured Cart Item';

  if (!resolvedTargetId && skuCode) {
    const matchedTarget = await prisma.scarcityTarget.findFirst({
      where: { skuId: String(skuCode).trim() },
      select: { id: true, name: true },
    });
    if (matchedTarget) {
      resolvedTargetId = matchedTarget.id;
      targetName = matchedTarget.name;
    }
  } else if (resolvedTargetId) {
    const matchedTarget = await prisma.scarcityTarget.findUnique({
      where: { id: resolvedTargetId },
      select: { id: true, name: true, skuId: true },
    });
    if (matchedTarget) {
      targetName = matchedTarget.name;
    }
  }

  return prisma.$transaction(async (tx) => {
    let queue = null;
    if (queueId) {
      queue = await tx.smartQueue.findUnique({
        where: { id: String(queueId) },
        include: { target: { select: { id: true, name: true, skuId: true } } },
      });
      if (!queue) {
        const err = new Error('SmartQueue slot not found');
        err.statusCode = 404;
        throw err;
      }
      if (queue.userId !== userId) {
        const err = new Error('Forbidden: you do not own this SmartQueue slot');
        err.statusCode = 403;
        throw err;
      }
      resolvedTargetId = queue.targetId;
      targetName = queue.target?.name || targetName;
    } else if (resolvedTargetId) {
      queue = await tx.smartQueue.findUnique({
        where: {
          uniq_user_target_queue: {
            userId,
            targetId: resolvedTargetId,
          },
        },
        include: { target: { select: { id: true, name: true, skuId: true } } },
      });
      if (queue?.target?.name) {
        targetName = queue.target.name;
      }
    }

    const idempotencyRef = queue
      ? `cart_pay_${queue.id}`
      : resolvedTargetId
      ? `cart_pay_${userId}_${resolvedTargetId}`
      : null;

    if (idempotencyRef) {
      const existingTx = await tx.creditTransaction.findFirst({
        where: {
          userId,
          type: 'CART_CAPTURE_PAYMENT',
          referenceId: idempotencyRef,
        },
      });
      if (existingTx || queue?.status === 'MATCHED') {
        const currentUser = await tx.user.findUnique({
          where: { id: userId },
          select: { credits: true },
        });
        return {
          success: true,
          alreadyPaid: true,
          deductedCredits: 0,
          newBalance: currentUser?.credits ?? existingTx?.balanceAfter ?? 0,
          queue,
          transaction: existingTx || null,
        };
      }
    }

    const debit = await tx.user.updateMany({
      where: { id: userId, credits: { gte: cost } },
      data: { credits: { decrement: cost } },
    });
    if (debit.count === 0) {
      const err = new Error(`Insufficient credits. Requires ${cost} Credits to complete cart checkout.`);
      err.statusCode = 402;
      throw err;
    }

    const updatedUser = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, credits: true },
    });

    let updatedQueue = queue;
    if (queue && ['WAITING', 'PROCESSING', 'NOTIFIED'].includes(queue.status)) {
      updatedQueue = await tx.smartQueue.update({
        where: { id: queue.id },
        data: { status: 'MATCHED', position: null },
        include: { target: { select: { id: true, name: true, skuId: true } } },
      });
    }

    const creditTx = await tx.creditTransaction.create({
      data: {
        userId,
        amount: -cost,
        balanceAfter: updatedUser.credits,
        type: 'CART_CAPTURE_PAYMENT',
        currency: 'USD',
        referenceId: idempotencyRef,
        description: `Thanh toán Captured Cart (-${cost} Credits) cho ${targetName}`,
      },
    });

    return {
      success: true,
      alreadyPaid: false,
      deductedCredits: cost,
      newBalance: updatedUser.credits,
      queue: updatedQueue,
      transaction: creditTx,
    };
  });
}

module.exports = {
  listSmartQueues,
  joinSmartQueue,
  leaveSmartQueue,
  payCapturedCart,
};
