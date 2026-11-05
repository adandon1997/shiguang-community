package com.example.resourcemanager.farm;

import jakarta.annotation.PostConstruct;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 时光农场业务实现，负责农场数据初始化、状态计算和全部服务端结算。
 */
@Service
public class FarmServiceImpl implements FarmService {

    private static final int INITIAL_COINS = 800;
    private static final int INITIAL_PLOTS = 6;
    private static final int MAX_PLOTS = 12;
    private static final int DAILY_STEAL_LIMIT = 5;
    private static final int MESSAGE_LIMIT_PER_MINUTE = 5;
    private static final int EXPERIENCE_PER_LEVEL = 180;
    private static final ZoneId GAME_ZONE = ZoneId.of("Asia/Shanghai");

    private static final Map<String, CropDefinition> CROPS = createCrops();

    private final JdbcTemplate jdbc;

    public FarmServiceImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 初始化农场相关数据表。
     */
    @PostConstruct
    public void initialize() {
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_profiles (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    user_id BIGINT NOT NULL UNIQUE,
                    coins INT NOT NULL DEFAULT 800,
                    experience INT NOT NULL DEFAULT 0,
                    level INT NOT NULL DEFAULT 1,
                    plot_count INT NOT NULL DEFAULT 6,
                    total_harvests INT NOT NULL DEFAULT 0,
                    total_stolen INT NOT NULL DEFAULT 0,
                    created_at BIGINT NOT NULL,
                    updated_at BIGINT NOT NULL,
                    INDEX idx_farm_profiles_experience (experience)
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_plots (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    profile_id BIGINT NOT NULL,
                    plot_index INT NOT NULL,
                    crop_code VARCHAR(32) NULL,
                    planted_at BIGINT NULL,
                    watered_at BIGINT NULL,
                    weeded_at BIGINT NULL,
                    pest_removed_at BIGINT NULL,
                    fertilized_at BIGINT NULL,
                    steal_count INT NOT NULL DEFAULT 0,
                    harvested_at BIGINT NULL,
                    UNIQUE KEY uk_farm_plot (profile_id, plot_index),
                    INDEX idx_farm_plots_profile (profile_id)
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_follows (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    follower_id BIGINT NOT NULL,
                    followee_id BIGINT NOT NULL,
                    created_at BIGINT NOT NULL,
                    UNIQUE KEY uk_farm_follow (follower_id, followee_id),
                    INDEX idx_farm_follows_followee (followee_id)
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_messages (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    owner_id BIGINT NOT NULL,
                    author_id BIGINT NOT NULL,
                    content VARCHAR(300) NOT NULL,
                    created_at BIGINT NOT NULL,
                    INDEX idx_farm_messages_owner (owner_id, created_at)
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_steals (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    plot_id BIGINT NOT NULL,
                    owner_id BIGINT NOT NULL,
                    thief_id BIGINT NOT NULL,
                    crop_code VARCHAR(32) NOT NULL,
                    coins INT NOT NULL,
                    created_at BIGINT NOT NULL,
                    UNIQUE KEY uk_farm_steal (plot_id, thief_id),
                    INDEX idx_farm_steals_thief (thief_id, created_at)
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_harvests (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    owner_id BIGINT NOT NULL,
                    plot_id BIGINT NOT NULL,
                    plot_index INT NOT NULL,
                    crop_code VARCHAR(32) NOT NULL,
                    crop_name VARCHAR(64) NOT NULL,
                    quantity INT NOT NULL,
                    coins INT NOT NULL,
                    experience INT NOT NULL,
                    harvested_at BIGINT NOT NULL,
                    INDEX idx_farm_harvests_owner (owner_id, harvested_at)
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS farm_visits (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    owner_id BIGINT NOT NULL,
                    visitor_id BIGINT NOT NULL,
                    visit_day VARCHAR(10) NOT NULL,
                    visited_at BIGINT NOT NULL,
                    UNIQUE KEY uk_farm_visit_day (owner_id, visitor_id, visit_day),
                    INDEX idx_farm_visits_owner (owner_id, visited_at)
                )
                """);
    }

    @Override
    @Transactional
    public Map<String, Object> dashboard(String username) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile current = ensureProfile(currentUser);
        return buildFarm(current, current, true);
    }

    @Override
    @Transactional
    public Map<String, Object> farmProfile(String username) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile owner = ensureProfile(currentUser);
        long serverTime = System.currentTimeMillis();
        List<Map<String, Object>> harvests = harvestHistory(owner.userId());
        List<Map<String, Object>> stolenFromMe = stealHistory(owner.userId(), true);
        List<Map<String, Object>> stolenByMe = stealHistory(owner.userId(), false);
        List<Map<String, Object>> recentVisitors = jdbc.queryForList(
                """
                SELECT v.visitor_id, u.username AS visitor_name,
                       MAX(v.visited_at) AS visited_at,
                       COUNT(*) AS visit_count
                  FROM farm_visits v
                  JOIN resource_users u ON u.id = v.visitor_id
                 WHERE v.owner_id = ? AND u.enabled = TRUE
                 GROUP BY v.visitor_id, u.username
                 ORDER BY visited_at DESC
                 LIMIT 30
                """,
                owner.userId());
        List<Map<String, Object>> messages = messageHistory(owner.userId());

        Map<String, Object> ownerInfo = new LinkedHashMap<>();
        ownerInfo.put("id", owner.userId());
        ownerInfo.put("username", owner.username());
        ownerInfo.put("level", owner.level());
        ownerInfo.put("experience", owner.experience());
        ownerInfo.put("experienceIntoLevel", owner.experience() % EXPERIENCE_PER_LEVEL);
        ownerInfo.put("experienceForNextLevel", EXPERIENCE_PER_LEVEL);
        ownerInfo.put(
                "experienceToNextLevel",
                EXPERIENCE_PER_LEVEL - owner.experience() % EXPERIENCE_PER_LEVEL);
        ownerInfo.put("nextLevelExperience", owner.level() * EXPERIENCE_PER_LEVEL);
        ownerInfo.put("coins", owner.coins());
        ownerInfo.put("plotCount", owner.plotCount());

        Map<String, Object> statistics = new LinkedHashMap<>();
        statistics.put("totalHarvests", owner.totalHarvests());
        statistics.put(
                "harvestRecords",
                queryLong(
                        "SELECT COUNT(*) FROM farm_harvests WHERE owner_id = ?",
                        owner.userId()));
        statistics.put(
                "harvestQuantity",
                queryLong(
                        "SELECT COALESCE(SUM(quantity), 0) FROM farm_harvests WHERE owner_id = ?",
                        owner.userId()));
        statistics.put(
                "harvestCoins",
                queryLong(
                        "SELECT COALESCE(SUM(coins), 0) FROM farm_harvests WHERE owner_id = ?",
                        owner.userId()));
        statistics.put(
                "stolenFromMe",
                queryLong(
                        "SELECT COUNT(*) FROM farm_steals WHERE owner_id = ?",
                        owner.userId()));
        statistics.put(
                "stolenByMe",
                queryLong(
                        "SELECT COUNT(*) FROM farm_steals WHERE thief_id = ?",
                        owner.userId()));
        statistics.put(
                "totalVisits",
                queryLong(
                        "SELECT COUNT(*) FROM farm_visits WHERE owner_id = ?",
                        owner.userId()));
        statistics.put(
                "uniqueVisitors",
                queryLong(
                        "SELECT COUNT(DISTINCT visitor_id) FROM farm_visits WHERE owner_id = ?",
                        owner.userId()));
        statistics.put(
                "todayVisits",
                queryLong(
                        """
                        SELECT COUNT(*)
                          FROM farm_visits
                         WHERE owner_id = ? AND visited_at >= ?
                        """,
                        owner.userId(),
                        startOfTodayMillis()));
        statistics.put(
                "messages",
                queryLong(
                        "SELECT COUNT(*) FROM farm_messages WHERE owner_id = ?",
                        owner.userId()));

        Map<String, Object> visits = new LinkedHashMap<>();
        visits.put("total", statistics.get("totalVisits"));
        visits.put("uniqueVisitors", statistics.get("uniqueVisitors"));
        visits.put("today", statistics.get("todayVisits"));
        visits.put("recent", recentVisitors);

        Map<String, Object> steals = new LinkedHashMap<>();
        steals.put("fromMe", stolenFromMe);
        steals.put("byMe", stolenByMe);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("owner", ownerInfo);
        result.put("statistics", statistics);
        result.put("harvests", harvests);
        result.put("steals", steals);
        result.put("visits", visits);
        result.put("messages", messages);
        result.put("serverTime", serverTime);
        return result;
    }

    @Override
    @Transactional
    public Map<String, Object> farm(String username, long userId) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile current = ensureProfile(currentUser);
        FarmUser targetUser = requireUser(userId);
        boolean self = current.userId() == targetUser.id();
        if (!self) {
            requireViewableFarm(current.userId(), targetUser);
        }
        Profile owner = ensureProfile(targetUser);
        if (!self) {
            recordFarmVisit(owner.userId(), current.userId());
        }
        return buildFarm(current, owner, self);
    }

    @Override
    @Transactional
    public Map<String, Object> plant(String username, long plotId, String cropCode) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile actor = ensureProfile(currentUser);
        PlotRow plot = lockPlot(plotId);
        requireOwnedPlot(actor, plot);
        if (plot.cropCode() != null && !plot.cropCode().isBlank()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "这块地已经种上作物了");
        }
        CropDefinition crop = requireCrop(cropCode);
        if (actor.level() < crop.unlockLevel()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "农场等级不足，暂时无法种植" + crop.name());
        }
        long now = System.currentTimeMillis();
        int changed = jdbc.update(
                "UPDATE farm_profiles SET coins = coins - ?, updated_at = ? WHERE id = ? AND coins >= ?",
                crop.seedCost(),
                now,
                actor.id(),
                crop.seedCost());
        if (changed != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "金币不足，无法购买种子");
        }
        jdbc.update(
                """
                UPDATE farm_plots
                   SET crop_code = ?, planted_at = ?, watered_at = NULL, weeded_at = NULL,
                       pest_removed_at = NULL, fertilized_at = NULL, steal_count = 0, harvested_at = NULL
                 WHERE id = ?
                """,
                crop.code(),
                now,
                plot.id());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("message", "种下了" + crop.name() + "，记得常来照料");
        result.put("cropCode", crop.code());
        result.put("coins", actor.coins() - crop.seedCost());
        result.put("plotId", plot.id());
        return result;
    }

    @Override
    @Transactional
    public Map<String, Object> care(String username, long plotId, String action) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile actor = ensureProfile(currentUser);
        PlotRow plot = lockPlot(plotId);
        requireOwnedPlot(actor, plot);
        if (plot.cropCode() == null || plot.cropCode().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "这块地还没有作物");
        }
        CropDefinition crop = requireCrop(plot.cropCode());
        long now = System.currentTimeMillis();
        if (isMature(plot, crop, now)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "作物已经成熟，快收获吧");
        }
        String normalizedAction = action == null ? "" : action.trim().toUpperCase();
        Long completedAt = switch (normalizedAction) {
            case "WATER" -> plot.wateredAt();
            case "WEED" -> plot.weededAt();
            case "PEST" -> plot.pestRemovedAt();
            case "FERTILIZE" -> plot.fertilizedAt();
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的农事操作");
        };
        if (completedAt != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, actionLabel(normalizedAction) + "已经完成过了");
        }
        int coins = actor.coins();
        if ("FERTILIZE".equals(normalizedAction)) {
            int cost = fertilizerCost(crop);
            int changed = jdbc.update(
                    "UPDATE farm_profiles SET coins = coins - ?, updated_at = ? WHERE id = ? AND coins >= ?",
                    cost,
                    now,
                    actor.id(),
                    cost);
            if (changed != 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "金币不足，无法购买有机肥");
            }
            coins -= cost;
        }
        String column = switch (normalizedAction) {
            case "WATER" -> "watered_at";
            case "WEED" -> "weeded_at";
            case "PEST" -> "pest_removed_at";
            case "FERTILIZE" -> "fertilized_at";
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的农事操作");
        };
        jdbc.update(
                "UPDATE farm_plots SET " + column + " = ? WHERE id = ?",
                now,
                plot.id());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("message", careMessage(normalizedAction));
        result.put("action", normalizedAction);
        result.put("coins", coins);
        result.put("plotId", plot.id());
        return result;
    }

    @Override
    @Transactional
    public Map<String, Object> harvest(String username, long plotId) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile actor = ensureProfile(currentUser);
        PlotRow plot = lockPlot(plotId);
        requireOwnedPlot(actor, plot);
        return harvestLockedPlot(actor, plot);
    }

    @Override
    @Transactional
    public Map<String, Object> harvestAll(String username) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile actor = ensureProfile(currentUser);
        List<Long> candidatePlotIds = jdbc.queryForList(
                """
                SELECT id
                  FROM farm_plots
                 WHERE profile_id = ?
                   AND crop_code IS NOT NULL
                 ORDER BY plot_index
                """,
                Long.class,
                actor.id());
        List<Long> harvestedPlotIds = new ArrayList<>();
        List<Map<String, Object>> harvests = new ArrayList<>();
        int totalCoins = 0;
        int totalExperience = 0;
        int latestCoins = actor.coins();
        int latestLevel = actor.level();
        boolean levelUp = false;
        for (Long candidatePlotId : candidatePlotIds) {
            PlotRow plot = lockPlot(candidatePlotId);
            requireOwnedPlot(actor, plot);
            CropDefinition crop = requireCrop(plot.cropCode());
            if (!isMature(plot, crop, System.currentTimeMillis())) {
                continue;
            }
            Map<String, Object> result = harvestLockedPlot(actor, plot);
            harvestedPlotIds.add(plot.id());
            harvests.add(result);
            totalCoins += intValue(result.get("coinsEarned"));
            totalExperience += intValue(result.get("experienceEarned"));
            latestCoins = intValue(result.get("coins"));
            latestLevel = intValue(result.get("level"));
            levelUp = levelUp || Boolean.TRUE.equals(result.get("levelUp"));
        }
        if (harvestedPlotIds.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "没有可以收获的成熟作物");
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put(
                "message",
                "一键丰收！收获 " + harvestedPlotIds.size() + " 块地，共赚 " + totalCoins + " 金币");
        result.put("harvestCount", harvestedPlotIds.size());
        result.put("coinsEarned", totalCoins);
        result.put("experienceEarned", totalExperience);
        result.put("coins", latestCoins);
        result.put("level", latestLevel);
        result.put("levelUp", levelUp);
        result.put("plotIds", harvestedPlotIds);
        result.put("harvests", harvests);
        return result;
    }

    /**
     * 结算一块已经加锁且已确认成熟的自有土地。
     *
     * @param actor 当前农场档案
     * @param plot 已加锁的土地
     * @return 单块土地的收获结果
     */
    private Map<String, Object> harvestLockedPlot(Profile actor, PlotRow plot) {
        if (plot.cropCode() == null || plot.cropCode().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "这块地还没有成熟作物");
        }
        CropDefinition crop = requireCrop(plot.cropCode());
        long now = System.currentTimeMillis();
        if (!isMature(plot, crop, now)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "作物还没有成熟");
        }
        Profile lockedActor = lockProfile(actor.id());
        int randomYield = ThreadLocalRandom.current().nextInt(-1, 3);
        int baseQuantity = Math.max(1, crop.baseYield() + randomYield);
        if (plot.fertilizedAt() != null) {
            baseQuantity = (int) Math.ceil(baseQuantity * 1.2);
        }
        int quantity = Math.max(1, baseQuantity - Math.min(plot.stealCount(), 2));
        int earnedCoins = quantity * crop.sellPrice();
        int experience = lockedActor.experience() + crop.xp();
        int level = levelForExperience(experience);
        jdbc.update(
                """
                UPDATE farm_profiles
                   SET coins = coins + ?, experience = ?, level = ?,
                       total_harvests = total_harvests + 1, updated_at = ?
                 WHERE id = ?
                """,
                earnedCoins,
                experience,
                level,
                now,
                lockedActor.id());
        jdbc.update(
                """
                UPDATE farm_plots
                   SET crop_code = NULL, planted_at = NULL, watered_at = NULL, weeded_at = NULL,
                       pest_removed_at = NULL, fertilized_at = NULL, steal_count = 0, harvested_at = ?
                 WHERE id = ?
                """,
                now,
                plot.id());
        jdbc.update(
                """
                INSERT INTO farm_harvests(
                    owner_id, plot_id, plot_index, crop_code, crop_name,
                    quantity, coins, experience, harvested_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                actor.userId(),
                plot.id(),
                plot.index(),
                crop.code(),
                crop.name(),
                quantity,
                earnedCoins,
                crop.xp(),
                now);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("message", "丰收啦！" + crop.name() + "卖出了好价钱");
        result.put("cropCode", crop.code());
        result.put("cropName", crop.name());
        result.put("quantity", quantity);
        result.put("coinsEarned", earnedCoins);
        result.put("coins", lockedActor.coins() + earnedCoins);
        result.put("experienceEarned", crop.xp());
        result.put("level", level);
        result.put("levelUp", level > lockedActor.level());
        result.put("plotId", plot.id());
        return result;
    }

    @Override
    @Transactional
    public Map<String, Object> steal(String username, long plotId) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile thief = ensureProfile(currentUser);
        PlotRow plot = lockPlot(plotId);
        if (plot.ownerUserId() == thief.userId()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不能偷自己农场的菜");
        }
        if (!isFollowing(thief.userId(), plot.ownerUserId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "关注对方农场后才能来偷菜");
        }
        if (plot.cropCode() == null || plot.cropCode().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "这块地现在没有作物");
        }
        CropDefinition crop = requireCrop(plot.cropCode());
        long now = System.currentTimeMillis();
        if (!isMature(plot, crop, now)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "作物还没有成熟，再等等吧");
        }
        if (plot.stealCount() >= 2) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "这块地已经被人光顾过两次了");
        }
        Integer duplicate = jdbc.queryForObject(
                "SELECT COUNT(*) FROM farm_steals WHERE plot_id = ? AND thief_id = ?",
                Integer.class,
                plot.id(),
                thief.userId());
        if (duplicate != null && duplicate > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "这块地你已经偷过一次了");
        }
        Integer stolenToday = jdbc.queryForObject(
                "SELECT COUNT(*) FROM farm_steals WHERE thief_id = ? AND created_at >= ?",
                Integer.class,
                thief.userId(),
                startOfTodayMillis());
        if (stolenToday != null && stolenToday >= DAILY_STEAL_LIMIT) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "今天已经偷了5次，明天再来吧");
        }
        int quantity = Math.max(1, crop.baseYield() / 4 + ThreadLocalRandom.current().nextInt(0, 2));
        int earnedCoins = Math.max(2, (int) Math.round(quantity * crop.sellPrice() * 0.35));
        jdbc.update(
                """
                INSERT INTO farm_steals(plot_id, owner_id, thief_id, crop_code, coins, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                plot.id(),
                plot.ownerUserId(),
                thief.userId(),
                crop.code(),
                earnedCoins,
                now);
        jdbc.update(
                "UPDATE farm_plots SET steal_count = steal_count + 1 WHERE id = ?",
                plot.id());
        jdbc.update(
                """
                UPDATE farm_profiles
                   SET coins = coins + ?, total_stolen = total_stolen + 1, updated_at = ?
                 WHERE id = ?
                """,
                earnedCoins,
                now,
                thief.id());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("message", "悄悄摘走了" + quantity + "份" + crop.name());
        result.put("cropCode", crop.code());
        result.put("cropName", crop.name());
        result.put("quantity", quantity);
        result.put("coinsEarned", earnedCoins);
        result.put("coins", thief.coins() + earnedCoins);
        result.put("ownerName", plot.ownerUsername());
        result.put("dailySteals", (stolenToday == null ? 0 : stolenToday) + 1);
        result.put("dailyLimit", DAILY_STEAL_LIMIT);
        return result;
    }

    @Override
    @Transactional
    public Map<String, Object> expand(String username) {
        FarmUser currentUser = requireUserByUsername(username);
        Profile profile = ensureProfile(currentUser);
        Profile locked = lockProfile(profile.id());
        if (locked.plotCount() >= MAX_PLOTS) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "农场已经扩建到最大规模");
        }
        int cost = expansionCost(locked.plotCount());
        int changed = jdbc.update(
                "UPDATE farm_profiles SET coins = coins - ?, plot_count = plot_count + 1, updated_at = ? WHERE id = ? AND coins >= ?",
                cost,
                System.currentTimeMillis(),
                locked.id(),
                cost);
        if (changed != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "金币不足，无法扩建土地");
        }
        jdbc.update(
                "INSERT INTO farm_plots(profile_id, plot_index) VALUES (?, ?)",
                locked.id(),
                locked.plotCount() + 1);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("message", "新土地开垦完成，农场规模更大了");
        result.put("plotCount", locked.plotCount() + 1);
        result.put("coins", locked.coins() - cost);
        result.put("nextCost", locked.plotCount() + 1 >= MAX_PLOTS ? null : expansionCost(locked.plotCount() + 1));
        return result;
    }

    @Override
    @Transactional
    public Map<String, Object> follow(String username, long userId, boolean follow) {
        FarmUser currentUser = requireUserByUsername(username);
        FarmUser target = requireUser(userId);
        if (currentUser.id() == target.id()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不能关注自己的农场");
        }
        if (!"viewer".equals(target.role())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "农场不存在");
        }
        long now = System.currentTimeMillis();
        if (follow) {
            jdbc.update(
                    "INSERT IGNORE INTO farm_follows(follower_id, followee_id, created_at) VALUES (?, ?, ?)",
                    currentUser.id(),
                    target.id(),
                    now);
        } else {
            jdbc.update(
                    "DELETE FROM farm_follows WHERE follower_id = ? AND followee_id = ?",
                    currentUser.id(),
                    target.id());
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("following", follow);
        result.put("message", follow ? "关注成功，可以随时去对方农场看看" : "已取消关注");
        result.put("userId", target.id());
        return result;
    }

    @Override
    @Transactional
    public List<Map<String, Object>> messages(String username, long userId) {
        FarmUser currentUser = requireUserByUsername(username);
        FarmUser target = requireUser(userId);
        requireViewableFarm(currentUser.id(), target);
        return messageHistory(target.id());
    }

    @Override
    @Transactional
    public Map<String, Object> addMessage(String username, long userId, String content) {
        FarmUser currentUser = requireUserByUsername(username);
        FarmUser target = requireUser(userId);
        requireViewableFarm(currentUser.id(), target);
        if (content == null || content.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "写点什么再发送吧");
        }
        String normalizedContent = content.trim();
        if (normalizedContent.length() > 300) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "留言不能超过300个字");
        }
        long now = System.currentTimeMillis();
        Integer recentCount = jdbc.queryForObject(
                """
                SELECT COUNT(*)
                  FROM farm_messages
                 WHERE author_id = ? AND owner_id = ? AND created_at >= ?
                """,
                Integer.class,
                currentUser.id(),
                target.id(),
                now - 60_000L);
        if (recentCount != null && recentCount >= MESSAGE_LIMIT_PER_MINUTE) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "留言太快了，稍后再试");
        }
        jdbc.update(
                """
                INSERT INTO farm_messages(owner_id, author_id, content, created_at)
                VALUES (?, ?, ?, ?)
                """,
                target.id(),
                currentUser.id(),
                normalizedContent,
                now);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("message", "留言已经贴到农场门口啦");
        result.put("authorId", currentUser.id());
        result.put("authorName", currentUser.username());
        result.put("content", normalizedContent);
        result.put("createdAt", now);
        return result;
    }

    private List<Map<String, Object>> harvestHistory(long ownerId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT id, plot_id, plot_index, crop_code, crop_name,
                       quantity, coins, experience, harvested_at
                  FROM farm_harvests
                 WHERE owner_id = ?
                 ORDER BY harvested_at DESC, id DESC
                 LIMIT 80
                """,
                ownerId);
        List<Map<String, Object>> history = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>(row);
            CropDefinition crop = CROPS.get(String.valueOf(row.get("crop_code")));
            item.put(
                    "accent",
                    crop == null ? "#cfae67" : crop.accent());
            history.add(item);
        }
        return history;
    }

    private List<Map<String, Object>> stealHistory(long userId, boolean farmOwner) {
        String ownerCondition = farmOwner ? "s.owner_id = ?" : "s.thief_id = ?";
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT s.id, s.plot_id, s.owner_id,
                       owner.username AS owner_name,
                       s.thief_id, thief.username AS thief_name,
                       s.crop_code, s.coins, s.created_at
                  FROM farm_steals s
                  JOIN resource_users owner ON owner.id = s.owner_id
                  JOIN resource_users thief ON thief.id = s.thief_id
                 WHERE %s
                 ORDER BY s.created_at DESC, s.id DESC
                 LIMIT 80
                """.formatted(ownerCondition),
                userId);
        List<Map<String, Object>> history = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>(row);
            CropDefinition crop = CROPS.get(String.valueOf(row.get("crop_code")));
            item.put("crop_name", crop == null ? row.get("crop_code") : crop.name());
            item.put("accent", crop == null ? "#cfae67" : crop.accent());
            history.add(item);
        }
        return history;
    }

    private List<Map<String, Object>> messageHistory(long ownerId) {
        return jdbc.queryForList(
                """
                SELECT m.id, m.author_id, u.username AS author_name, m.content, m.created_at
                  FROM farm_messages m
                  JOIN resource_users u ON u.id = m.author_id
                 WHERE m.owner_id = ?
                 ORDER BY m.id DESC
                 LIMIT 80
                """,
                ownerId);
    }

    private void recordFarmVisit(long ownerId, long visitorId) {
        jdbc.update(
                """
                INSERT IGNORE INTO farm_visits(owner_id, visitor_id, visit_day, visited_at)
                VALUES (?, ?, ?, ?)
                """,
                ownerId,
                visitorId,
                LocalDate.now(GAME_ZONE).toString(),
                System.currentTimeMillis());
    }

    private Map<String, Object> buildFarm(Profile current, Profile owner, boolean self) {
        long now = System.currentTimeMillis();
        List<Map<String, Object>> plotRows = jdbc.queryForList(
                """
                SELECT id, plot_index, crop_code, planted_at, watered_at, weeded_at,
                       pest_removed_at, fertilized_at, steal_count, harvested_at
                  FROM farm_plots
                 WHERE profile_id = ?
                 ORDER BY plot_index
                """,
                owner.id());
        List<Long> stolenPlotIds = jdbc.queryForList(
                "SELECT plot_id FROM farm_steals WHERE owner_id = ? AND thief_id = ?",
                Long.class,
                owner.userId(),
                current.userId());
        int dailySteals = countDailySteals(current.userId());
        List<Map<String, Object>> plots = new ArrayList<>();
        for (Map<String, Object> row : plotRows) {
            plots.add(buildPlot(row, owner, current, self, now, stolenPlotIds, dailySteals));
        }

        Map<String, Object> ownerInfo = new LinkedHashMap<>();
        ownerInfo.put("id", owner.userId());
        ownerInfo.put("username", owner.username());
        ownerInfo.put("level", owner.level());
        ownerInfo.put("experience", owner.experience());
        ownerInfo.put("experienceIntoLevel", owner.experience() % EXPERIENCE_PER_LEVEL);
        ownerInfo.put("experienceForNextLevel", EXPERIENCE_PER_LEVEL);
        ownerInfo.put("plotCount", owner.plotCount());
        if (self) {
            ownerInfo.put("coins", owner.coins());
        }

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalHarvests", owner.totalHarvests());
        stats.put("totalStolen", owner.totalStolen());
        stats.put("plantedCount", plots.stream()
                .filter(plot -> plot.get("crop") != null)
                .count());
        stats.put("matureCount", plots.stream()
                .filter(plot -> Boolean.TRUE.equals(plot.get("mature")))
                .count());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("owner", ownerInfo);
        result.put("stats", stats);
        result.put("plots", plots);
        result.put("isSelf", self);
        result.put("isFollowing", !self && isFollowing(current.userId(), owner.userId()));
        result.put("dailySteals", dailySteals);
        result.put("dailyStealLimit", DAILY_STEAL_LIMIT);
        result.put("serverTime", now);
        if (self) {
            result.put("seeds", seedCatalog(owner.level()));
            result.put("expansion", expansionInfo(owner));
            result.put("community", community(current));
        }
        return result;
    }

    private Map<String, Object> buildPlot(
            Map<String, Object> row,
            Profile owner,
            Profile current,
            boolean self,
            long now,
            List<Long> stolenPlotIds,
            int dailySteals) {
        PlotRow plot = plotRow(row, owner);
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", plot.id());
        view.put("index", plot.index());
        view.put("stolenCount", plot.stealCount());
        if (plot.cropCode() == null || plot.cropCode().isBlank()) {
            view.put("status", "EMPTY");
            view.put("crop", null);
            view.put("mature", false);
            view.put("progress", 0);
            view.put("stage", 0);
            view.put("stageLabel", "空地");
            return view;
        }
        CropDefinition crop = CROPS.get(plot.cropCode());
        if (crop == null) {
            view.put("status", "EMPTY");
            view.put("crop", null);
            view.put("mature", false);
            view.put("progress", 0);
            view.put("stage", 0);
            view.put("stageLabel", "空地");
            return view;
        }
        long growSeconds = effectiveGrowSeconds(plot, crop);
        double progress = Math.min(1.0, Math.max(0.0, (now - plot.plantedAt()) / (growSeconds * 1000.0)));
        boolean mature = progress >= 1.0;
        int stage = growthStage(progress, mature);
        long readyAt = plot.plantedAt() + growSeconds * 1000L;
        long remainingSeconds = Math.max(0, (readyAt - now + 999) / 1000);
        boolean stolenByCurrent = stolenPlotIds.contains(plot.id());
        boolean canSteal = !self
                && isFollowing(current.userId(), owner.userId())
                && mature
                && plot.stealCount() < 2
                && !stolenByCurrent
                && dailySteals < DAILY_STEAL_LIMIT;

        Map<String, Object> cropInfo = new LinkedHashMap<>();
        cropInfo.put("code", crop.code());
        cropInfo.put("name", crop.name());
        cropInfo.put("subtitle", crop.subtitle());
        cropInfo.put("description", crop.description());
        cropInfo.put("accent", crop.accent());
        cropInfo.put("growMinutes", crop.growMinutes());
        cropInfo.put("sellPrice", crop.sellPrice());
        cropInfo.put("experience", crop.xp());
        cropInfo.put("baseYield", crop.baseYield());

        Map<String, Object> care = new LinkedHashMap<>();
        care.put("watered", plot.wateredAt() != null);
        care.put("weeded", plot.weededAt() != null);
        care.put("pestRemoved", plot.pestRemovedAt() != null);
        care.put("fertilized", plot.fertilizedAt() != null);
        care.put("fertilizerCost", fertilizerCost(crop));
        care.put("weedVisible", plot.weededAt() == null && progress >= 0.32 && !mature);
        care.put("pestVisible", plot.pestRemovedAt() == null && progress >= 0.56 && !mature);

        view.put("status", mature ? "MATURE" : "GROWING");
        view.put("crop", cropInfo);
        view.put("mature", mature);
        view.put("progress", progress);
        view.put("percent", (int) Math.round(progress * 100));
        view.put("stage", stage);
        view.put("stageLabel", stageLabel(stage));
        view.put("plantedAt", plot.plantedAt());
        view.put("readyAt", readyAt);
        view.put("remainingSeconds", remainingSeconds);
        view.put("effectiveGrowSeconds", growSeconds);
        view.put("care", care);
        view.put("canSteal", canSteal);
        view.put("stolenByCurrent", stolenByCurrent);
        view.put("estimatedHarvestCoins", estimatedHarvestCoins(crop, plot));
        return view;
    }

    private Map<String, Object> community(Profile current) {
        List<Map<String, Object>> following = farmerCards(
                """
                SELECT u.id AS user_id, u.username, COALESCE(p.level, 1) AS level,
                       COALESCE(p.experience, 0) AS experience,
                       COALESCE(p.plot_count, 6) AS plot_count,
                       COALESCE(p.total_harvests, 0) AS total_harvests,
                       (SELECT COUNT(*) FROM farm_plots fp WHERE fp.profile_id = p.id AND fp.crop_code IS NOT NULL) AS planted_count
                  FROM farm_follows f
                  JOIN resource_users u ON u.id = f.followee_id
                  LEFT JOIN farm_profiles p ON p.user_id = u.id
                 WHERE f.follower_id = ? AND u.enabled = TRUE AND u.role = 'viewer'
                 ORDER BY COALESCE(p.experience, 0) DESC, u.id
                 LIMIT 30
                """,
                true,
                current.userId());
        List<Map<String, Object>> recommended = farmerCards(
                """
                SELECT u.id AS user_id, u.username, COALESCE(p.level, 1) AS level,
                       COALESCE(p.experience, 0) AS experience,
                       COALESCE(p.plot_count, 6) AS plot_count,
                       COALESCE(p.total_harvests, 0) AS total_harvests,
                       (SELECT COUNT(*) FROM farm_plots fp WHERE fp.profile_id = p.id AND fp.crop_code IS NOT NULL) AS planted_count
                  FROM resource_users u
                  LEFT JOIN farm_profiles p ON p.user_id = u.id
                 WHERE u.enabled = TRUE AND u.role = 'viewer' AND u.id <> ?
                   AND NOT EXISTS (
                       SELECT 1 FROM farm_follows f
                        WHERE f.follower_id = ? AND f.followee_id = u.id
                   )
                 ORDER BY COALESCE(p.experience, 0) DESC, u.id
                 LIMIT 12
                """,
                false,
                current.userId(),
                current.userId());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("following", following);
        result.put("recommended", recommended);
        result.put("followingCount", following.size());
        result.put("dailySteals", countDailySteals(current.userId()));
        result.put("dailyStealLimit", DAILY_STEAL_LIMIT);
        return result;
    }

    private List<Map<String, Object>> farmerCards(String sql, boolean following, Object... arguments) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, arguments);
        List<Map<String, Object>> cards = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> card = new LinkedHashMap<>();
            card.put("userId", longValue(row.get("user_id")));
            card.put("username", String.valueOf(row.get("username")));
            card.put("level", intValue(row.get("level")));
            card.put("experience", intValue(row.get("experience")));
            card.put("plotCount", intValue(row.get("plot_count")));
            card.put("totalHarvests", intValue(row.get("total_harvests")));
            card.put("plantedCount", intValue(row.get("planted_count")));
            card.put("following", following);
            cards.add(card);
        }
        return cards;
    }

    private Map<String, Object> expansionInfo(Profile profile) {
        boolean maxed = profile.plotCount() >= MAX_PLOTS;
        int cost = maxed ? 0 : expansionCost(profile.plotCount());
        Map<String, Object> expansion = new LinkedHashMap<>();
        expansion.put("currentPlots", profile.plotCount());
        expansion.put("maxPlots", MAX_PLOTS);
        expansion.put("nextCost", maxed ? null : cost);
        expansion.put("maxed", maxed);
        expansion.put("canAfford", !maxed && profile.coins() >= cost);
        return expansion;
    }

    private List<Map<String, Object>> seedCatalog(int level) {
        List<Map<String, Object>> seeds = new ArrayList<>();
        for (CropDefinition crop : CROPS.values()) {
            Map<String, Object> seed = new LinkedHashMap<>();
            seed.put("code", crop.code());
            seed.put("name", crop.name());
            seed.put("subtitle", crop.subtitle());
            seed.put("description", crop.description());
            seed.put("seedCost", crop.seedCost());
            seed.put("growMinutes", crop.growMinutes());
            seed.put("sellPrice", crop.sellPrice());
            seed.put("baseYield", crop.baseYield());
            seed.put("experience", crop.xp());
            seed.put("unlockLevel", crop.unlockLevel());
            seed.put("accent", crop.accent());
            seed.put("available", level >= crop.unlockLevel());
            seeds.add(seed);
        }
        return seeds;
    }

    private Profile ensureProfile(FarmUser user) {
        long now = System.currentTimeMillis();
        jdbc.update(
                """
                INSERT IGNORE INTO farm_profiles(
                    user_id, coins, experience, level, plot_count, total_harvests, total_stolen, created_at, updated_at
                ) VALUES (?, ?, 0, 1, ?, 0, 0, ?, ?)
                """,
                user.id(),
                INITIAL_COINS,
                INITIAL_PLOTS,
                now,
                now);
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT p.id, p.user_id, u.username, p.coins, p.experience, p.level,
                       p.plot_count, p.total_harvests, p.total_stolen
                  FROM farm_profiles p
                  JOIN resource_users u ON u.id = p.user_id
                 WHERE p.user_id = ?
                """,
                user.id());
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "农场档案创建失败");
        }
        Profile profile = profileFromRow(rows.get(0));
        for (int index = 1; index <= profile.plotCount(); index++) {
            jdbc.update(
                    "INSERT IGNORE INTO farm_plots(profile_id, plot_index) VALUES (?, ?)",
                    profile.id(),
                    index);
        }
        return profile;
    }

    private Profile profileFromRow(Map<String, Object> row) {
        return new Profile(
                longValue(row.get("id")),
                longValue(row.get("user_id")),
                String.valueOf(row.get("username")),
                intValue(row.get("coins")),
                intValue(row.get("experience")),
                intValue(row.get("level")),
                intValue(row.get("plot_count")),
                intValue(row.get("total_harvests")),
                intValue(row.get("total_stolen")));
    }

    private Profile lockProfile(long profileId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT p.id, p.user_id, u.username, p.coins, p.experience, p.level,
                       p.plot_count, p.total_harvests, p.total_stolen
                  FROM farm_profiles p
                  JOIN resource_users u ON u.id = p.user_id
                 WHERE p.id = ?
                 FOR UPDATE
                """,
                profileId);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "农场档案不存在");
        }
        return profileFromRow(rows.get(0));
    }

    private PlotRow lockPlot(long plotId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT p.id, p.profile_id, p.plot_index, p.crop_code, p.planted_at,
                       p.watered_at, p.weeded_at, p.pest_removed_at, p.fertilized_at,
                       p.steal_count, p.harvested_at, fp.user_id AS owner_user_id, u.username AS owner_username
                  FROM farm_plots p
                  JOIN farm_profiles fp ON fp.id = p.profile_id
                  JOIN resource_users u ON u.id = fp.user_id
                 WHERE p.id = ?
                 FOR UPDATE
                """,
                plotId);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "土地不存在");
        }
        return plotRow(rows.get(0), null);
    }

    private PlotRow plotRow(Map<String, Object> row, Profile owner) {
        long profileId = row.containsKey("profile_id")
                ? longValue(row.get("profile_id"))
                : owner.id();
        long ownerUserId = row.containsKey("owner_user_id")
                ? longValue(row.get("owner_user_id"))
                : owner.userId();
        String ownerUsername = row.containsKey("owner_username")
                ? String.valueOf(row.get("owner_username"))
                : owner.username();
        return new PlotRow(
                longValue(row.get("id")),
                profileId,
                intValue(row.get("plot_index")),
                nullableString(row.get("crop_code")),
                nullableLong(row.get("planted_at")),
                nullableLong(row.get("watered_at")),
                nullableLong(row.get("weeded_at")),
                nullableLong(row.get("pest_removed_at")),
                nullableLong(row.get("fertilized_at")),
                intValue(row.get("steal_count")),
                nullableLong(row.get("harvested_at")),
                ownerUserId,
                ownerUsername);
    }

    private void requireOwnedPlot(Profile actor, PlotRow plot) {
        if (plot.profileId() != actor.id() || plot.ownerUserId() != actor.userId()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "只能照料自己农场里的土地");
        }
    }

    private void requireViewableFarm(long currentUserId, FarmUser target) {
        if (currentUserId == target.id()) {
            return;
        }
        if (!"viewer".equals(target.role())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "农场不存在");
        }
        if (!isFollowing(currentUserId, target.id())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "关注对方农场后才能进入");
        }
    }

    private boolean isFollowing(long followerId, long followeeId) {
        Integer count = jdbc.queryForObject(
                """
                SELECT COUNT(*)
                  FROM farm_follows
                 WHERE follower_id = ? AND followee_id = ?
                """,
                Integer.class,
                followerId,
                followeeId);
        return count != null && count > 0;
    }

    private FarmUser requireUserByUsername(String username) {
        if (username == null || username.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "请先登录");
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT id, username, role
                  FROM resource_users
                 WHERE username = ? AND enabled = TRUE
                """,
                username);
        if (rows.size() != 1) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "账号不可用，请重新登录");
        }
        Map<String, Object> row = rows.get(0);
        return new FarmUser(
                longValue(row.get("id")),
                String.valueOf(row.get("username")),
                String.valueOf(row.get("role")));
    }

    private FarmUser requireUser(long userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT id, username, role
                  FROM resource_users
                 WHERE id = ? AND enabled = TRUE
                """,
                userId);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在");
        }
        Map<String, Object> row = rows.get(0);
        return new FarmUser(
                longValue(row.get("id")),
                String.valueOf(row.get("username")),
                String.valueOf(row.get("role")));
    }

    private CropDefinition requireCrop(String cropCode) {
        if (cropCode == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请选择要种植的作物");
        }
        CropDefinition crop = CROPS.get(cropCode.trim().toUpperCase());
        if (crop == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "未知的作物品种");
        }
        return crop;
    }

    private boolean isMature(PlotRow plot, CropDefinition crop, long now) {
        if (plot.plantedAt() == null) {
            return false;
        }
        long growSeconds = effectiveGrowSeconds(plot, crop);
        return now >= plot.plantedAt() + growSeconds * 1000L;
    }

    private long effectiveGrowSeconds(PlotRow plot, CropDefinition crop) {
        double reduction = 0.0;
        if (plot.wateredAt() != null) {
            reduction += 0.10;
        }
        if (plot.weededAt() != null) {
            reduction += 0.05;
        }
        if (plot.pestRemovedAt() != null) {
            reduction += 0.05;
        }
        if (plot.fertilizedAt() != null) {
            reduction += 0.08;
        }
        return Math.max(20L, Math.round(crop.growMinutes() * 60.0 * (1.0 - reduction)));
    }

    private int growthStage(double progress, boolean mature) {
        if (mature) {
            return 4;
        }
        if (progress < 0.12) {
            return 0;
        }
        if (progress < 0.35) {
            return 1;
        }
        if (progress < 0.65) {
            return 2;
        }
        return 3;
    }

    private String stageLabel(int stage) {
        return switch (stage) {
            case 0 -> "刚刚播种";
            case 1 -> "嫩芽破土";
            case 2 -> "茁壮生长";
            case 3 -> "即将成熟";
            case 4 -> "可以收获";
            default -> "生长中";
        };
    }

    private int estimatedHarvestCoins(CropDefinition crop, PlotRow plot) {
        double multiplier = plot.fertilizedAt() == null ? 1.0 : 1.2;
        int quantity = (int) Math.ceil(crop.baseYield() * multiplier);
        return quantity * crop.sellPrice();
    }

    private int fertilizerCost(CropDefinition crop) {
        return Math.max(12, crop.seedCost() / 5);
    }

    private int expansionCost(int currentPlotCount) {
        return 600 + Math.max(0, currentPlotCount - INITIAL_PLOTS) * 300;
    }

    private int levelForExperience(int experience) {
        return 1 + experience / EXPERIENCE_PER_LEVEL;
    }

    private int countDailySteals(long userId) {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM farm_steals WHERE thief_id = ? AND created_at >= ?",
                Integer.class,
                userId,
                startOfTodayMillis());
        return count == null ? 0 : count;
    }

    private long startOfTodayMillis() {
        return LocalDate.now(GAME_ZONE)
                .atStartOfDay(GAME_ZONE)
                .toInstant()
                .toEpochMilli();
    }

    private String actionLabel(String action) {
        return switch (action) {
            case "WATER" -> "浇水";
            case "WEED" -> "除草";
            case "PEST" -> "除虫";
            case "FERTILIZE" -> "施肥";
            default -> "农事操作";
        };
    }

    private String careMessage(String action) {
        return switch (action) {
            case "WATER" -> "浇水完成，作物生长速度提升 10%";
            case "WEED" -> "杂草清理干净，作物生长速度提升 5%";
            case "PEST" -> "害虫已经被赶走，作物生长速度提升 5%";
            case "FERTILIZE" -> "有机肥生效，生长加速且产量提升 20%";
            default -> "农事操作完成";
        };
    }

    private static Map<String, CropDefinition> createCrops() {
        Map<String, CropDefinition> crops = new LinkedHashMap<>();
        addCrop(crops, new CropDefinition(
                "WHEAT", "春小麦", "金色麦浪", 20, 3, 8, 4, 8, 1, "#d9a52a",
                "风吹过时沙沙作响的麦穗，新手农场最稳妥的选择。"));
        addCrop(crops, new CropDefinition(
                "CARROT", "水果胡萝卜", "脆甜橙心", 35, 5, 9, 6, 11, 1, "#de7935",
                "藏在松软泥土里的橙色惊喜，缨叶越茂盛，根茎越甜。"));
        addCrop(crops, new CropDefinition(
                "CORN", "糯玉米", "夏日金黄", 60, 10, 12, 8, 16, 2, "#e5b33f",
                "一排排挺拔的玉米秆，成熟时会在风里摇出沙沙声。"));
        addCrop(crops, new CropDefinition(
                "TOMATO", "红宝石番茄", "藤蔓红果", 95, 18, 14, 10, 23, 3, "#d9503f",
                "阳光越充足，果实越红润，是农场餐桌上的常客。"));
        addCrop(crops, new CropDefinition(
                "STRAWBERRY", "奶油草莓", "柔软甜香", 140, 30, 16, 13, 31, 4, "#d84862",
                "需要细心照料的娇气果子，但没人能拒绝它的香气。"));
        addCrop(crops, new CropDefinition(
                "SUNFLOWER", "向日葵", "追逐太阳", 210, 45, 18, 16, 42, 5, "#e8b72f",
                "金黄花瓣永远朝着太阳，收获时能装满一整筐葵花籽。"));
        addCrop(crops, new CropDefinition(
                "PUMPKIN", "蜜栗南瓜", "秋日暖橙", 300, 70, 20, 20, 58, 6, "#d9752e",
                "慢吞吞长大的胖南瓜，适合留到丰收节做成南瓜派。"));
        addCrop(crops, new CropDefinition(
                "WATERMELON", "沙瓤西瓜", "清凉一夏", 420, 100, 22, 25, 77, 8, "#4d925c",
                "藤蔓铺满田垄，敲一敲浑圆的瓜皮，会听见夏天的回响。"));
        addCrop(crops, new CropDefinition(
                "GRAPE", "紫雾葡萄", "藤架珠串", 580, 150, 24, 30, 105, 10, "#79538f",
                "顺着木架攀爬的葡萄藤，成熟后像挂满了紫色宝石。"));
        return Collections.unmodifiableMap(crops);
    }

    private static void addCrop(Map<String, CropDefinition> crops, CropDefinition crop) {
        crops.put(crop.code(), crop);
    }

    private static long longValue(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        return Long.parseLong(String.valueOf(value));
    }

    private static int intValue(Object value) {
        if (value == null) {
            return 0;
        }
        if (value instanceof Number number) {
            return number.intValue();
        }
        return Integer.parseInt(String.valueOf(value));
    }

    private long queryLong(String sql, Object... arguments) {
        Long value = jdbc.queryForObject(sql, Long.class, arguments);
        return value == null ? 0L : value;
    }

    private static Long nullableLong(Object value) {
        return value == null ? null : longValue(value);
    }

    private static String nullableString(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private record FarmUser(long id, String username, String role) {
    }

    private record Profile(
            long id,
            long userId,
            String username,
            int coins,
            int experience,
            int level,
            int plotCount,
            int totalHarvests,
            int totalStolen) {
    }

    private record PlotRow(
            long id,
            long profileId,
            int index,
            String cropCode,
            Long plantedAt,
            Long wateredAt,
            Long weededAt,
            Long pestRemovedAt,
            Long fertilizedAt,
            int stealCount,
            Long harvestedAt,
            long ownerUserId,
            String ownerUsername) {
    }

    private record CropDefinition(
            String code,
            String name,
            String subtitle,
            int seedCost,
            int growMinutes,
            int baseYield,
            int sellPrice,
            int xp,
            int unlockLevel,
            String accent,
            String description) {
    }
}
