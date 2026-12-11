using System;
using System.Diagnostics;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Filters;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.Services;

namespace OgretmenAjanda.Api.Filters
{
    /// <summary>
    /// Sisteme giriş yapan tüm kullanıcıların (Admin, İdareci, Öğretmen, Öğrenci, Veli)
    /// gerçekleştirdiği tüm yazma/değiştirme işlemlerini otomatik olarak detaylı loglar.
    /// Controller içinde manuel log atılmışsa mükerrer kayıt oluşturmaz.
    /// </summary>
    public class AuditActionFilter : IAsyncActionFilter
    {
        private readonly AppDbContext _context;
        private readonly IAuditLogService _auditLogService;

        public AuditActionFilter(AppDbContext context, IAuditLogService auditLogService)
        {
            _context = context;
            _auditLogService = auditLogService;
        }

        public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
        {
            var req = context.HttpContext.Request;
            var method = req.Method.ToUpperInvariant();
            var path = req.Path.Value ?? "";

            // Sadece authenticated kullanıcıların yazma/silme/güncelleme işlemlerini veya özel akışları izle
            // (Logların kendisini, health/version kontrolünü ve salt okuma GET'leri hariç tut)
            bool isMutating = method == "POST" || method == "PUT" || method == "PATCH" || method == "DELETE";
            bool isExcludedPath =
                path.Contains("/audit-logs", StringComparison.OrdinalIgnoreCase) ||
                path.Contains("/health", StringComparison.OrdinalIgnoreCase) ||
                path.Contains("/version", StringComparison.OrdinalIgnoreCase) ||
                path.Contains("/auth/login", StringComparison.OrdinalIgnoreCase) ||
                path.Contains("/auth/track-session", StringComparison.OrdinalIgnoreCase);

            var sw = Stopwatch.StartNew();
            var executed = await next();
            sw.Stop();

            if (!isMutating || isExcludedPath)
                return;

            var user = context.HttpContext.User;
            if (user?.Identity?.IsAuthenticated != true)
                return;

            // Eğer controller kendi içinde AuditLog kaydı zaten eklediyse tekrar ekleme
            if (context.HttpContext.Items.ContainsKey("AuditLogged"))
                return;

            try
            {
                var userIdStr = user.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!Guid.TryParse(userIdStr, out var userId))
                    return;

                var role = user.FindFirstValue(ClaimTypes.Role) ?? "UNKNOWN";
                var userName = user.FindFirstValue(ClaimTypes.Name) ?? user.Identity?.Name;
                var fullName = user.FindFirstValue("FullName") ?? userName;

                Guid? schoolId = null;
                if (context.RouteData.Values.TryGetValue("schoolId", out var rSid) && Guid.TryParse(rSid?.ToString(), out var parsedRouteSid))
                {
                    schoolId = parsedRouteSid;
                }
                else if (req.Query.TryGetValue("schoolId", out var qSid) && Guid.TryParse(qSid.ToString(), out var parsedQuerySid))
                {
                    schoolId = parsedQuerySid;
                }
                else if (Guid.TryParse(user.FindFirstValue("SchoolId"), out var claimSid))
                {
                    schoolId = claimSid;
                }

                var controllerName = context.RouteData.Values["controller"]?.ToString() ?? "System";
                var actionName = context.RouteData.Values["action"]?.ToString() ?? method;
                var statusCode = context.HttpContext.Response?.StatusCode ?? 200;
                var (deviceType, platformDetail) = AuditLogService.DetectClientDevice(req);
                var ip = context.HttpContext.Connection?.RemoteIpAddress?.ToString();

                var actionType = method switch
                {
                    "POST" => "CREATE",
                    "PUT" => "UPDATE",
                    "PATCH" => "UPDATE",
                    "DELETE" => "DELETE",
                    _ => method
                };

                var detailsJson = JsonSerializer.Serialize(new
                {
                    method,
                    path,
                    statusCode,
                    durationMs = sw.ElapsedMilliseconds,
                    device = deviceType,
                    platform = platformDetail,
                    query = req.QueryString.HasValue ? req.QueryString.Value : null
                });

                var desc = $"{fullName ?? userName} ({AuditLogService.GetRoleLabel(role)}) → {controllerName}/{actionName} [{method} {statusCode}, {sw.ElapsedMilliseconds}ms, {platformDetail}]";

                await _auditLogService.LogAsync(
                    _context,
                    schoolId,
                    userId,
                    userName,
                    fullName,
                    role,
                    actionType,
                    controllerName,
                    null,
                    desc,
                    detailsJson,
                    ip
                );
                await _context.SaveChangesAsync();
            }
            catch
            {
                // Audit log hatası ana isteği bozmamalı
            }
        }
    }
}
