package api

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"fin/server/internal/service"
)

func NewRouter(app *service.Service, environment string) http.Handler {
	gin.SetMode(gin.ReleaseMode)
	router := gin.New()
	router.Use(gin.Recovery(), guard(environment))
	router.NoRoute(func(c *gin.Context) {
		reject(c, http.StatusNotFound, "That address doesn't exist.")
	})

	api := router.Group("/api")
	api.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "environment": environment})
	})
	api.GET("/dashboard", load(app.Dashboard))
	api.GET("/trends", load(app.Trends))

	api.GET("/accounts", load(app.Accounts))
	api.POST("/accounts", create(app.CreateAccount))
	api.PUT("/accounts/:id", update(app.UpdateAccount))
	api.DELETE("/accounts/:id", byID(app.DeleteAccount))
	api.POST("/accounts/:id/reconcile", update(app.ReconcileAccount))

	api.GET("/wallets", load(app.Wallets))
	api.POST("/wallets", create(app.CreateWallet))
	api.PUT("/wallets/:id", update(app.UpdateWallet))
	api.DELETE("/wallets/:id", byID(app.DeleteWallet))
	api.POST("/wallets/:id/reconcile", update(app.ReconcileWallet))

	api.GET("/cards", load(app.Cards))
	api.POST("/cards", create(app.CreateCard))
	api.PUT("/cards/:id", update(app.UpdateCard))
	api.DELETE("/cards/:id", byID(app.DeleteCard))
	api.PUT("/bills/:id", update(app.UpdateBill))

	api.GET("/categories", load(app.Categories))
	api.POST("/categories", create(app.CreateCategory))
	api.PUT("/categories/:id", update(app.UpdateCategory))
	api.DELETE("/categories/:id", byID(app.DeleteCategory))

	api.GET("/transactions", listTransactions(app))
	api.POST("/transactions", create(app.CreateTransaction))
	api.PUT("/transactions/:id", update(app.UpdateTransaction))
	api.DELETE("/transactions/:id", byID(app.DeleteTransaction))

	api.GET("/deletions", load(app.Deletions))
	api.POST("/deletions/:id/restore", byID(app.RestoreDeletion))

	api.GET("/recurring", load(app.RecurringBills))
	api.POST("/recurring", create(app.CreateRecurring))
	api.PUT("/recurring/:id", update(app.UpdateRecurring))
	api.DELETE("/recurring/:id", byID(app.DeleteRecurring))
	api.GET("/dues", load(app.OpenDues))
	api.POST("/dues/:id/record", update(app.RecordDue))
	api.PUT("/dues/:id/skipped", update(app.SkipDue))

	api.GET("/salaries", load(app.Salaries))
	api.POST("/salaries", create(app.CreateSalary))
	api.DELETE("/salaries/:id", byID(app.DeleteSalary))

	api.GET("/loans", load(app.Loans))
	api.POST("/loans", create(app.CreateLoan))
	api.PUT("/loans/:id", update(app.UpdateLoan))
	api.DELETE("/loans/:id", byID(app.DeleteLoan))
	api.PUT("/borrowers/:id", update(app.RenameBorrower))

	api.GET("/instruments", load(app.Instruments))
	api.PUT("/instruments/:id", update(app.RenameInstrument))
	api.PUT("/instruments/:id/listing", update(app.MatchInstrument))
	api.POST("/instruments/:id/prices", update(app.SetPrice))
	api.GET("/listings", listListings(app))
	api.GET("/price-sources", load(app.PriceSources))
	api.GET("/holdings", load(app.Holdings))

	api.GET("/trades", load(app.Trades))
	api.POST("/trades", create(app.CreateTrade))
	api.PUT("/trades/:id", update(app.UpdateTrade))
	api.DELETE("/trades/:id", byID(app.DeleteTrade))

	api.GET("/sips", load(app.Sips))
	api.POST("/sips", create(app.CreateSip))
	api.PUT("/sips/:id", update(app.UpdateSip))
	api.DELETE("/sips/:id", byID(app.DeleteSip))
	api.PUT("/sips/:id/amount", update(app.ChangeSipAmount))
	api.GET("/instalments", load(app.OpenInstalments))
	api.POST("/instalments/:id/record", update(app.RecordInstalment))
	api.PUT("/instalments/:id/skipped", update(app.SkipInstalment))

	api.GET("/ipos", load(app.Ipos))
	api.POST("/ipos", create(app.CreateIpo))
	api.PUT("/ipos/:id", update(app.UpdateIpo))
	api.DELETE("/ipos/:id", byID(app.DeleteIpo))
	api.POST("/ipos/:id/allot", update(app.AllotIpo))
	api.POST("/ipos/:id/release", update(app.ReleaseIpo))
	api.POST("/ipos/:id/reopen", byID(app.ReopenIpo))

	api.GET("/options", load(app.Options))
	api.POST("/options", create(app.CreateOption))
	api.PUT("/options/:id", update(app.UpdateOption))
	api.DELETE("/options/:id", byID(app.DeleteOption))
	api.POST("/options/:id/close", update(app.CloseOption))
	api.POST("/options/:id/reopen", byID(app.ReopenOption))
	api.POST("/options/:id/prices", update(app.SetOptionPrice))

	return router
}
