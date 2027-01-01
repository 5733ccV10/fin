package api

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"

	"fin/server/internal/model"
	"fin/server/internal/service"
)

const (
	defaultPage = 50
	maxPage     = 200
)

func load[T any](read func() (T, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		result, err := read()
		if err != nil {
			fail(c, err)
			return
		}
		c.JSON(http.StatusOK, result)
	}
}

func create[In any](save func(In) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		if in, ok := readBody[In](c); ok {
			finish(c, save(in))
		}
	}
}

func update[In any](save func(int64, In) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := readID(c)
		if !ok {
			return
		}
		if in, ok := readBody[In](c); ok {
			finish(c, save(id, in))
		}
	}
}

func byID(run func(int64) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		if id, ok := readID(c); ok {
			finish(c, run(id))
		}
	}
}

func listTransactions(app *service.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		filter := service.TransactionFilter{
			Kind:   c.Query("kind"),
			Method: c.Query("method"),
			Text:   c.Query("text"),
			Limit:  defaultPage,
		}
		err := errors.Join(
			queryDate(c, "from", &filter.From),
			queryDate(c, "to", &filter.To),
			queryNumber(c, "accountId", &filter.AccountID),
			queryNumber(c, "walletId", &filter.WalletID),
			queryNumber(c, "cardId", &filter.CardID),
			queryNumber(c, "billId", &filter.BillID),
			queryNumber(c, "categoryId", &filter.CategoryID),
			queryNumber(c, "limit", &filter.Limit),
			queryNumber(c, "offset", &filter.Offset),
		)
		if err != nil {
			reject(c, http.StatusBadRequest, err.Error())
			return
		}
		if filter.Limit < 1 || filter.Limit > maxPage || filter.Offset < 0 {
			reject(c, http.StatusBadRequest, "That page doesn't exist.")
			return
		}

		page, err := app.Transactions(filter)
		if err != nil {
			fail(c, err)
			return
		}
		c.JSON(http.StatusOK, page)
	}
}

func listListings(app *service.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		listings, err := app.Listings(c.Query("kind"), c.Query("text"))
		if err != nil {
			fail(c, err)
			return
		}
		c.JSON(http.StatusOK, listings)
	}
}

func queryDate(c *gin.Context, name string, target *model.Date) error {
	text := c.Query(name)
	if text == "" {
		return nil
	}
	date, err := model.ParseDate(text)
	if err != nil {
		return err
	}
	*target = date
	return nil
}

func queryNumber[T int | int64](c *gin.Context, name string, target *T) error {
	text := c.Query(name)
	if text == "" {
		return nil
	}
	number, err := strconv.ParseInt(text, 10, 64)
	if err != nil {
		return errors.New(name + " must be a whole number")
	}
	*target = T(number)
	return nil
}

func readID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id < 1 {
		reject(c, http.StatusNotFound, "That address doesn't exist.")
		return 0, false
	}
	return id, true
}

func readBody[In any](c *gin.Context) (In, bool) {
	var in In
	decoder := json.NewDecoder(c.Request.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&in); err != nil {
		reject(c, http.StatusBadRequest, "The request isn't valid: "+err.Error())
		return in, false
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		reject(c, http.StatusBadRequest, "The request has extra content after the JSON.")
		return in, false
	}
	return in, true
}

func finish(c *gin.Context, err error) {
	if err != nil {
		fail(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func fail(c *gin.Context, err error) {
	var known *service.Error
	if errors.As(err, &known) {
		reject(c, known.Status, known.Message)
		return
	}

	var refused *pgconn.PgError
	if errors.As(err, &refused) {
		switch refused.Code {
		case "23503":
			reject(c, http.StatusConflict, "This is still in use, so it can't be deleted.")
			return
		case "23505":
			reject(c, http.StatusConflict, "There is already one with the same name or date.")
			return
		case "22003", "23514":
			log.Printf("The database rejected a value: %v", err)
			reject(c, http.StatusUnprocessableEntity, "One of the values isn't allowed.")
			return
		}
	}

	log.Printf("%s %s failed: %v", c.Request.Method, c.Request.URL.Path, err)
	reject(c, http.StatusInternalServerError, "Something went wrong. The server's terminal has the details.")
}
